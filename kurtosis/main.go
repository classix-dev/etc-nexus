// Command nexus-kurtosis checks devnet configurations and WASP traces without an engine.
package main

import (
	"bytes"
	_ "embed"
	"encoding/json"
	"errors"
	"fmt"
	"io"
	"os"
	"unicode/utf8"

	starjson "go.starlark.net/lib/json"
	"go.starlark.net/starlark"
	"go.starlark.net/starlarkstruct"
)

//go:embed wasp/main.star
var source string

//go:embed devnet/main.star
var devnetSource string

const (
	maxInput = 64 << 10
	usage    = "usage: nexus-kurtosis check-config | replay-devnet | preview | example | replay"
)

// Only the string equality form of plan.verify is exposed. There is no
// filesystem, module loader, command execution or connection to a runtime.
func verify(_ *starlark.Thread, fn *starlark.Builtin, args starlark.Tuple, kwargs []starlark.Tuple) (starlark.Value, error) {
	var value, assertion, target, description string
	if err := starlark.UnpackArgs(fn.Name(), args, kwargs, "value", &value, "assertion", &assertion,
		"target_value", &target, "description", &description); err != nil {
		return nil, err
	}
	if assertion != "==" || value != target {
		return nil, fmt.Errorf("verification failed at %s", description)
	}
	return starlark.None, nil
}

// Kurtosis uses the Starlark JSON library. Reject ambiguous input before
// decoding, since that library accepts repeated keys and retains the last.
func checkValue(dec *json.Decoder, depth int) error {
	if depth > 8 {
		return errors.New("JSON input is too deeply nested")
	}
	token, err := dec.Token()
	if err != nil {
		return err
	}
	if token != json.Delim('{') && token != json.Delim('[') {
		return nil
	}
	keys := make(map[string]bool)
	for dec.More() {
		if token == json.Delim('{') {
			key, err := dec.Token()
			if err != nil {
				return err
			}
			name, ok := key.(string)
			if !ok || keys[name] {
				return errors.New("invalid or duplicate field")
			}
			keys[name] = true
		}
		if err := checkValue(dec, depth+1); err != nil {
			return err
		}
	}
	_, err = dec.Token()
	return err
}

func readObject(t *starlark.Thread, input io.Reader, kind string) (*starlark.Dict, error) {
	raw, err := io.ReadAll(io.LimitReader(input, maxInput+1))
	if err != nil {
		return nil, err
	}
	if len(raw) > maxInput || !utf8.Valid(raw) || !json.Valid(raw) || bytes.TrimSpace(raw)[0] != '{' {
		return nil, fmt.Errorf("expected one JSON %s object of at most 64 KiB", kind)
	}
	dec := json.NewDecoder(bytes.NewReader(raw))
	dec.UseNumber()
	if err := checkValue(dec, 0); err != nil {
		return nil, err
	}
	value, err := starlark.Call(t, starjson.Module.Members["decode"], starlark.Tuple{starlark.String(raw)}, nil)
	if err != nil {
		return nil, err
	}
	return value.(*starlark.Dict), nil
}

func checkConfig(t *starlark.Thread, input io.Reader) (starlark.Value, error) {
	args, err := readObject(t, input, "configuration")
	if err != nil {
		return nil, err
	}
	// Resolve the package's globals without providing a plan or HTTP implementation.
	globals, err := starlark.ExecFile(t, "devnet/main.star", devnetSource, starlark.StringDict{
		"json": starjson.Module, "PostHttpRequestRecipe": starlark.None,
	})
	if err != nil {
		return nil, err
	}
	return starlark.Call(t, globals["_check_config"], nil, args.Items())
}

func handoff(t *starlark.Thread, command string, input io.Reader) (starlark.Value, error) {
	globals, err := starlark.ExecFile(t, "wasp/main.star", source, nil)
	if err != nil {
		return nil, err
	}
	plan := starlarkstruct.FromStringDict(starlark.String("plan"), starlark.StringDict{
		"verify": starlark.NewBuiltin("verify", verify),
	})
	fn, args := globals["run"], starlark.Tuple{plan}
	switch command {
	case "preview":
	case "example":
		fn, args = globals["example_trace"], nil
	case "replay":
		trace, err := readObject(t, input, "trace")
		if err != nil {
			return nil, err
		}
		args = append(args, trace)
	default:
		return nil, errors.New(usage)
	}
	return starlark.Call(t, fn, args, nil)
}

func evaluate(command string, input io.Reader) ([]byte, error) {
	t := &starlark.Thread{Name: "offline-" + command}
	t.SetMaxExecutionSteps(100000)
	var result starlark.Value
	var err error
	switch command {
	case "check-config":
		result, err = checkConfig(t, input)
	case "replay-devnet":
		result, err = replayDevnet(t, input)
	default:
		result, err = handoff(t, command, input)
	}
	if err != nil {
		return nil, err
	}
	encoded, err := starlark.Call(t, starjson.Module.Members["encode"], starlark.Tuple{result}, nil)
	if err != nil {
		return nil, err
	}
	return []byte(encoded.(starlark.String)), nil
}

func main() {
	if len(os.Args) != 2 {
		fmt.Fprintln(os.Stderr, usage)
		os.Exit(2)
	}
	data, err := evaluate(os.Args[1], os.Stdin)
	if err != nil {
		fmt.Fprintln(os.Stderr, err)
		os.Exit(1)
	}
	if _, err := os.Stdout.Write(append(data, '\n')); err != nil {
		fmt.Fprintln(os.Stderr, err)
		os.Exit(1)
	}
}
