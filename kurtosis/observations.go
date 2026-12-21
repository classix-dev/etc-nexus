package main

import (
	"bytes"
	_ "embed"
	"encoding/json"
	"fmt"
	"io"

	"github.com/itchyny/gojq"
	starjson "go.starlark.net/lib/json"
	"go.starlark.net/starlark"
	"go.starlark.net/starlarkstruct"
)

//go:embed recorded.star
var recordedSource string

type object = map[string]any

// Only the embedded package can supply jq expressions. Replay runs the same
// extractors as the plan against the original JSON-RPC envelopes.
func extractResponse(body object, fields *starlark.Dict) (starlark.Value, error) {
	out := starlark.NewDict(fields.Len() + 1)
	if err := out.SetKey(starlark.String("code"), starlark.MakeInt(200)); err != nil {
		return nil, err
	}
	for _, item := range fields.Items() {
		key, query := item[0].(starlark.String), item[1].(starlark.String)
		expr, err := gojq.Parse(string(query))
		if err != nil {
			return nil, err
		}
		iter := expr.Run(body)
		result, _ := iter.Next()
		value, ok := result.(string)
		if _, more := iter.Next(); !ok || more {
			return nil, fmt.Errorf("expected a single string for %s, got %v", key, result)
		}
		if err := out.SetKey("extract."+key, starlark.String(value)); err != nil {
			return nil, err
		}
	}
	return out, nil
}

// The observation keys correspond to the four specific read-only requests
// in devnet/main.star. Never use a service name or reply to choose a URL.
type observations struct {
	Args struct {
		Network string   `json:"network"`
		Clients []string `json:"clients"`
		Tx      string   `json:"tx_hash"`
		Height  string   `json:"block_number"`
	} `json:"args"`
	Replies map[string]map[string]object `json:"observations"`
}

func (o *observations) reply(_ *starlark.Thread, fn *starlark.Builtin, args starlark.Tuple, kwargs []starlark.Tuple) (starlark.Value, error) {
	var client, body string
	var fields *starlark.Dict
	if err := starlark.UnpackArgs(fn.Name(), args, kwargs, "client", &client, "body", &body, "extract", &fields); err != nil {
		return nil, err
	}
	var req struct {
		Method string
		Params json.RawMessage
	}
	if err := json.Unmarshal([]byte(body), &req); err != nil {
		return nil, err
	}
	var key string
	switch req.Method + string(req.Params) {
	case "eth_chainId[]":
		key = "chain"
	case `eth_getBlockByNumber["0x0",false]`:
		key = "genesis"
	case `eth_getTransactionReceipt["` + o.Args.Tx + `"]`:
		key = "receipt"
	case `eth_getBlockByNumber["` + o.Args.Height + `",false]`:
		key = "block"
	default:
		return nil, fmt.Errorf("unexpected devnet read")
	}
	response := o.Replies[client][key]
	if response == nil {
		return nil, fmt.Errorf("missing %s %s observation", client, key)
	}
	return extractResponse(response, fields)
}

func replayDevnet(t *starlark.Thread, r io.Reader) (starlark.Value, error) {
	raw, err := io.ReadAll(io.LimitReader(r, maxInput+1))
	if err != nil {
		return nil, err
	}
	envelope, err := readObject(t, bytes.NewReader(raw), "devnet observation")
	if err != nil {
		return nil, err
	}
	v, _, _ := envelope.Get(starlark.String("args"))
	params, ok := v.(*starlark.Dict)
	if !ok || envelope.Len() != 2 {
		return nil, fmt.Errorf("expected args and observations")
	}
	var o observations
	decoder := json.NewDecoder(bytes.NewReader(raw))
	decoder.DisallowUnknownFields()
	if err := decoder.Decode(&o); err != nil {
		return nil, err
	}
	if len(o.Replies) != len(o.Args.Clients) {
		return nil, fmt.Errorf("participant count mismatch")
	}
	for _, client := range o.Args.Clients {
		if len(o.Replies[client]) != 4 {
			return nil, fmt.Errorf("expected four observations per service")
		}
	}
	plan, err := starlark.ExecFile(t, "recorded.star", recordedSource, starlark.StringDict{
		"reply": starlark.NewBuiltin("reply", o.reply), "struct": starlark.NewBuiltin("struct", starlarkstruct.Make),
	})
	if err != nil {
		return nil, err
	}
	script, err := starlark.ExecFile(t, "devnet/main.star", devnetSource, starlark.StringDict{
		"json": starjson.Module, "PostHttpRequestRecipe": plan["PostHttpRequestRecipe"],
	})
	if err != nil {
		return nil, err
	}
	result, err := starlark.Call(t, script["run"], starlark.Tuple{plan["plan"]}, params.Items())
	if err != nil {
		return nil, err
	}
	if err := result.(*starlark.Dict).SetKey(starlark.String("mode"), starlark.String("recorded-devnet")); err != nil {
		return nil, err
	}
	return result, nil
}
