package main

import (
	"bytes"
	"encoding/json"
	"fmt"
	"os"
	"strings"
	"testing"

	starjson "go.starlark.net/lib/json"
	"go.starlark.net/starlark"
	"go.starlark.net/starlarkstruct"
)

const (
	devnetGenesis = "0x12cc331b39571efd31c02c73e2eda6a5fb691aedbb68120ef8b1629b93024cd9"
	testHeight    = "0x42"
)

var (
	testTx    = "0x" + strings.Repeat("a", 64)
	testBlock = "0x" + strings.Repeat("b", 64)
	testRoot  = "0x" + strings.Repeat("c", 64)
)

type localChain struct {
	faultClient string
	fault       string
	calls       map[string]int
}

func (chain localChain) reply(_ *starlark.Thread, fn *starlark.Builtin, args starlark.Tuple, kwargs []starlark.Tuple) (starlark.Value, error) {
	var client, body string
	var fields *starlark.Dict
	if err := starlark.UnpackArgs(fn.Name(), args, kwargs, "client", &client, "body", &body, "extract", &fields); err != nil {
		return nil, err
	}
	var request struct {
		JSONRPC, Method string
		ID              int
		Params          json.RawMessage
	}
	if err := json.Unmarshal([]byte(body), &request); err != nil {
		return nil, err
	}
	if request.JSONRPC != "2.0" || request.ID != 1 {
		return nil, fmt.Errorf("unexpected JSON-RPC envelope")
	}
	key := client + "/" + request.Method
	chain.calls[key]++
	fault := ""
	if client == chain.faultClient {
		fault = chain.fault
		if fault == "unavailable" {
			return nil, fmt.Errorf("%s unavailable", client)
		}
	}
	block := testBlock
	if fault == "fork" {
		block = "0x" + strings.Repeat("d", 64)
	}
	response := object{"id": 1, "jsonrpc": "2.0"}
	switch request.Method + string(request.Params) {
	case "eth_chainId[]":
		response["result"] = "0x20a81"
		if fault == "chain" {
			response["result"] = "0x3d"
		}
	case `eth_getBlockByNumber["0x0",false]`:
		hash := devnetGenesis
		if fault == "genesis" {
			hash = testBlock
		}
		response["result"] = object{"hash": hash}
	case `eth_getTransactionReceipt["` + testTx + `"]`:
		receipt := object{"transactionHash": testTx, "blockHash": block, "blockNumber": testHeight, "status": "0x1"}
		response["result"] = receipt
		if chain.calls[key] == 1 || fault == "pending" {
			response["result"] = nil
		}
		switch fault {
		case "revert":
			receipt["status"] = "0x0"
		case "orphan":
			receipt["blockHash"] = testRoot
		case "transaction":
			receipt["transactionHash"] = testRoot
		case "error":
			response["error"] = object{"code": -32000}
		}
	case `eth_getBlockByNumber["0x42",false]`:
		header := object{"number": testHeight, "hash": block, "stateRoot": testRoot, "transactions": []any{testTx}}
		switch fault {
		case "root":
			header["stateRoot"] = testBlock
		case "absent":
			header["transactions"] = []any{}
		case "duplicate":
			header["transactions"] = []any{testTx, testTx}
		case "missing":
			delete(header, "stateRoot")
		case "height":
			header["number"] = "0x43"
		}
		response["result"] = header
	default:
		return nil, fmt.Errorf("unexpected RPC %s", body)
	}
	return extractResponse(response, fields)
}

func (chain localChain) run(raw []byte) (starlark.Value, error) {
	t := &starlark.Thread{Name: "devnet-test"}
	t.SetMaxExecutionSteps(100000)
	params, err := readObject(t, bytes.NewReader(raw), "configuration")
	if err != nil {
		return nil, err
	}
	mock, err := starlark.ExecFile(t, "recorded.star", recordedSource, starlark.StringDict{
		"reply":  starlark.NewBuiltin("reply", chain.reply),
		"struct": starlark.NewBuiltin("struct", starlarkstruct.Make),
	})
	if err != nil {
		return nil, err
	}
	script, err := starlark.ExecFile(t, "devnet/main.star", nil, starlark.StringDict{
		"json": starjson.Module, "PostHttpRequestRecipe": mock["PostHttpRequestRecipe"],
	})
	if err != nil {
		return nil, err
	}
	return starlark.Call(t, script["run"], starlark.Tuple{mock["plan"]}, params.Items())
}

func testConfig(clients ...string) object {
	return object{"network": "local-devnet", "clients": clients, "tx_hash": testTx, "block_number": testHeight}
}

func TestLocalDevnet(t *testing.T) {
	file, err := os.ReadFile("configs/local-devnet.json")
	if err != nil {
		t.Fatal(err)
	}
	for _, tc := range []struct {
		name string
		raw  []byte
		want []string
	}{
		{"local-devnet", file, []string{"core-geth", "fukuii", "getc", "netc", "retc"}},
		{"independent pair", encode(t, testConfig("retc", "fukuii")), []string{"retc", "fukuii"}},
		{"three services", encode(t, testConfig("netc", "getc", "core-geth")), []string{"netc", "getc", "core-geth"}},
	} {
		t.Run(tc.name, func(t *testing.T) {
			check := output(t, "check-config", tc.raw)
			if check["mode"] != "config-only" || check["network"] != "local-devnet" || check["qualification"] != false ||
				!bytes.Equal(encode(t, check["clients"]), encode(t, tc.want)) {
				t.Fatalf("unexpected configuration summary %v", check)
			}
			chain := localChain{calls: map[string]int{}}
			result, err := chain.run(tc.raw)
			if err != nil {
				t.Fatal(err)
			}
			var names []starlark.Value
			for _, client := range tc.want {
				names = append(names, starlark.String(client))
				if chain.calls[client+"/eth_chainId"] != 1 || chain.calls[client+"/eth_getBlockByNumber"] != 2 ||
					chain.calls[client+"/eth_getTransactionReceipt"] != 2 {
					t.Fatalf("unexpected requests %v", chain.calls)
				}
			}
			if len(chain.calls) != 3*len(tc.want) {
				t.Fatalf("unexpected extra requests %v", chain.calls)
			}
			expectedResult := starlark.StringDict{
				"network":       starlark.String("local-devnet"),
				"clients":       starlark.NewList(names),
				"qualification": starlark.False,
				"block_hash":    starlark.String(testBlock),
				"state_root":    starlark.String(testRoot),
			}
			for field, expected := range expectedResult {
				got, found, err := result.(*starlark.Dict).Get(starlark.String(field))
				if err != nil || !found {
					t.Fatalf("missing %s in %v", field, result)
				}
				if same, err := starlark.Equal(got, expected); err != nil || !same {
					t.Fatalf("expected %s = %v, got %v", field, expected, got)
				}
			}
		})
	}
}

func TestLocalDevnetRejects(t *testing.T) {
	clients := []string{"core-geth", "fukuii", "getc", "netc", "retc"}
	raw := encode(t, testConfig(clients...))
	for fault, want := range map[string]string{
		"unavailable": "unavailable",
		"chain":       "local chain ID", "genesis": "local genesis", "error": "JSON-RPC response",
		"pending": "timeout", "revert": "successful execution", "transaction": "receipt transaction",
		"orphan": "canonical receipt", "fork": "matching block hash", "root": "matching state root",
		"height": "canonical height", "missing": "header hashes", "absent": "inclusion", "duplicate": "inclusion",
	} {
		for _, client := range clients {
			t.Run(client+"/"+fault, func(t *testing.T) {
				chain := localChain{faultClient: client, fault: fault, calls: map[string]int{}}
				_, err := chain.run(raw)
				if err == nil || !strings.Contains(err.Error(), client) || !strings.Contains(err.Error(), want) {
					t.Fatalf("expected %s rejection containing %q, got %v", client, want, err)
				}
			})
		}
	}
}

func TestLocalDevnetRejectsBeforeRPC(t *testing.T) {
	reject := func(t *testing.T, raw []byte) {
		t.Helper()
		if result, err := evaluate("check-config", bytes.NewReader(raw)); err == nil || len(result) != 0 {
			t.Fatalf("configuration passed offline validation: %s", result)
		}
		chain := localChain{calls: map[string]int{}}
		if _, err := chain.run(raw); err == nil || len(chain.calls) != 0 {
			t.Fatalf("invalid configuration: err=%v, calls=%v", err, chain.calls)
		}
	}
	for _, tc := range []struct {
		name, key string
		value     any
	}{
		{"shared network", "network", "shared-devnet"},
		{"legacy argument", "extra_clients", []string{"retc"}},
		{"chain override", "chain_id", "0x3d"},
		{"genesis override", "genesis", testBlock},
		{"custom endpoint", "rpc_url", "https://example.invalid"},
		{"null", "clients", nil},
		{"string", "clients", "retc"},
		{"empty", "clients", []string{}},
		{"singleton", "clients", []string{"retc"}},
		{"duplicate", "clients", []string{"netc", "getc", "netc"}},
		{"unknown", "clients", []string{"fukuii", "other"}},
		{"mixed", "clients", []any{"getc", 1}},
		{"address", "clients", []string{"getc", "https://example.invalid"}},
		{"bad hash", "tx_hash", "bad"},
		{"latest", "block_number", "latest"},
		{"genesis", "block_number", "0x0"},
		{"leading zero", "block_number", "0x01"},
	} {
		t.Run(tc.name, func(t *testing.T) {
			args := testConfig("getc", "netc")
			args[tc.key] = tc.value
			reject(t, encode(t, args))
		})
	}
	for field := range testConfig("getc", "netc") {
		t.Run("missing "+field, func(t *testing.T) {
			args := testConfig("getc", "netc")
			delete(args, field)
			reject(t, encode(t, args))
		})
	}
	for _, bad := range []string{"", "null", "[]", "{} {}", strings.Repeat(" ", maxInput) + "{}",
		`{"network":"shared-devnet","network":"local-devnet","clients":["netc","getc"],"tx_hash":"` + testTx + `","block_number":"0x42"}`} {
		reject(t, []byte(bad))
	}
}
