package main

import (
	"bytes"
	"strings"
	"testing"
)

func recordedFixture() object {
	args := testConfig("core-geth", "fukuii", "getc", "netc", "retc")
	nodes := object{}
	reply := func(value any) object { return object{"jsonrpc": "2.0", "id": 1, "result": value} }
	for _, name := range args["clients"].([]string) {
		nodes[name] = object{
			"chain":   reply("0x20a81"),
			"genesis": reply(object{"hash": devnetGenesis}),
			"receipt": reply(object{"blockNumber": testHeight, "blockHash": testBlock, "transactionHash": testTx, "status": "0x1"}),
			"block":   reply(object{"number": testHeight, "hash": testBlock, "stateRoot": testRoot, "transactions": []string{testTx}}),
		}
	}
	return object{"args": args, "observations": nodes}
}

func TestRecordedDevnet(t *testing.T) {
	got := output(t, "replay-devnet", encode(t, recordedFixture()))
	if got["state_root"] != testRoot || got["block_hash"] != testBlock || got["tx_hash"] != testTx ||
		got["mode"] != "recorded-devnet" || got["qualification"] != false || len(got["clients"].([]any)) != 5 {
		t.Fatalf("unexpected summary %v", got)
	}
	for _, test := range []struct {
		name   string
		change func(object, object, object)
	}{
		{"extra", func(_ object, all object, _ object) { all["other"] = object{} }},
		{"absent", func(_ object, all object, _ object) { delete(all, "retc") }},
		{"network", func(a object, _ object, _ object) { a["network"] = "shared" }},
		{"custom endpoint", func(a object, _ object, _ object) { a["rpc"] = "unused" }},
		{"replaced client", func(_ object, all object, n object) { all["other"] = n; delete(all, "retc") }},
		{"incorrect state", func(_ object, _ object, n object) { n["block"].(object)["result"].(object)["stateRoot"] = testBlock }},
		{"pending", func(_ object, _ object, n object) { n["receipt"].(object)["result"] = nil }},
		{"status", func(_ object, _ object, n object) { n["receipt"].(object)["result"].(object)["status"] = "0x0" }},
		{"rpc error", func(_ object, _ object, n object) { n["block"].(object)["error"] = object{"code": -1} }},
		{"missing field", func(_ object, _ object, n object) { delete(n, "chain") }},
		{"extra field", func(_ object, _ object, n object) { n["boot"] = object{} }},
		{"missing receipt", func(_ object, _ object, n object) { n["receipt"] = nil }},
	} {
		t.Run(test.name, func(t *testing.T) {
			r := recordedFixture()
			nodes := r["observations"].(object)
			test.change(r["args"].(object), nodes, nodes["retc"].(object))
			if result, err := evaluate("replay-devnet", bytes.NewReader(encode(t, r))); err == nil || len(result) != 0 {
				t.Fatalf("invalid replay accepted: %s", result)
			}
		})
	}
	for _, raw := range []string{"", "[]", "{}{}", strings.Repeat(" ", maxInput) + "{}", `{"args":{}, "args":{}}`} {
		if result, err := evaluate("replay-devnet", strings.NewReader(raw)); err == nil || len(result) != 0 {
			t.Fatal("invalid input")
		}
	}
}
