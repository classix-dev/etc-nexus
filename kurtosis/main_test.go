package main

import (
	"bytes"
	"encoding/json"
	"strings"
	"testing"
)

func output(t *testing.T, command string, input []byte) object {
	t.Helper()
	raw, err := evaluate(command, bytes.NewReader(input))
	if err != nil {
		t.Fatal(err)
	}
	var result object
	if err := json.Unmarshal(raw, &result); err != nil {
		t.Fatal(err)
	}
	return result
}

func encode(t *testing.T, v any) []byte {
	t.Helper()
	b, err := json.Marshal(v)
	if err != nil {
		t.Fatal(err)
	}
	return b
}

func TestPreviewAndReplay(t *testing.T) {
	preview := output(t, "preview", nil)
	if preview["qualification"] != false || preview["mode"] != "preview" {
		t.Fatal("preview must never be qualification evidence")
	}
	steps := preview["steps"].([]any)
	phases := []string{"genesis", "seeded", "first_sync", "disconnected", "late_join", "handoff"}
	if len(steps) != len(phases) {
		t.Fatalf("unexpected steps: %d", len(steps))
	}
	for i, phase := range phases {
		if steps[i].(object)["phase"] != phase {
			t.Fatalf("expected %s at step %d", phase, i)
		}
	}
	trace := output(t, "example", nil)
	// Exercise a different clock from the example, including the inclusive deadline.
	trace["checkpoints"].([]any)[5].(object)["elapsed_ms"] = 180000
	replay := output(t, "replay", encode(t, trace))
	if replay["qualification"] != false || replay["mode"] != "offline-replay" ||
		replay["checkpoints"] != 6.0 || replay["elapsed_ms"] != 180000.0 {
		t.Fatalf("unexpected result %v", replay)
	}
}

func TestRejectInvalidEvidence(t *testing.T) {
	for _, tc := range []struct {
		name, want string
		change     func(object, []any)
	}{
		{"wrong scenario", "scenario", func(r object, _ []any) { r["scenario"] = "other" }},
		{"wrong fixture", "fixture digest", func(r object, _ []any) { r["fixture_sha256"] = "other" }},
		{"missing phase", "one observation", func(r object, c []any) { r["checkpoints"] = c[:5] }},
		{"reordered", "seeded order", func(_ object, c []any) { c[1], c[2] = c[2], c[1] }},
		{"no disconnect", "disconnected", func(_ object, c []any) { c[3] = c[2] }},
		{"timeout", "elapsed_ms", func(_ object, c []any) { c[5].(object)["elapsed_ms"] = 180001 }},
		{"clock reversal", "elapsed_ms", func(_ object, c []any) { c[4].(object)["elapsed_ms"] = 1 }},
		{"unknown participant", "participants", func(_ object, c []any) {
			c[5].(object)["nodes"].(object)["other"] = object{}
		}},
		{"untrusted option", "fields", func(r object, _ []any) { r["live"] = true }},
	} {
		t.Run(tc.name, func(t *testing.T) {
			trace := output(t, "example", nil)
			tc.change(trace, trace["checkpoints"].([]any))
			reject(t, encode(t, trace), tc.want)
		})
	}
}

func TestRejectInvalidNodes(t *testing.T) {
	for _, tc := range []struct {
		name          string
		step          int
		client, field string
		value         any
	}{
		{"early connection", 0, "getc", "eth_peers", []string{"core-geth"}},
		{"short import", 1, "getc", "imports", 5},
		{"wrong sync mode", 2, "core-geth", "mode", "snap"},
		{"wrong head", 2, "core-geth", "head", "other"},
		{"peer still present", 3, "core-geth", "eth_peers", []string{"getc"}},
		{"preloaded target", 4, "netc", "height", 6},
		{"source returned", 5, "getc", "stopped", false},
		{"relay restarted", 5, "core-geth", "starts", 2},
		{"relay reseeded", 5, "core-geth", "imports", 6},
		{"target seeded", 5, "netc", "imports", 6},
		{"extra peer", 5, "netc", "eth_peers", []string{"core-geth", "getc"}},
		{"wrong state", 5, "netc", "state_root", "other"},
		{"boolean counter", 5, "netc", "starts", true},
	} {
		t.Run(tc.name, func(t *testing.T) {
			trace := output(t, "example", nil)
			row := trace["checkpoints"].([]any)[tc.step].(object)
			row["nodes"].(object)[tc.client].(object)[tc.field] = tc.value
			reject(t, encode(t, trace), row["phase"].(string)+" "+tc.client+" "+tc.field)
		})
	}
}

func reject(t *testing.T, raw []byte, want string) {
	t.Helper()
	result, err := evaluate("replay", bytes.NewReader(raw))
	if len(result) != 0 || err == nil || !strings.Contains(err.Error(), want) {
		t.Fatalf("expected rejection containing %q, got %q, %v", want, result, err)
	}
}

func TestInputBoundary(t *testing.T) {
	for _, raw := range []string{"", "null", "[]", "{} {}", strings.Repeat(" ", maxInput) + "{}"} {
		reject(t, []byte(raw), "one JSON trace")
	}
	reject(t, []byte(`{"checkpoints":[{"nodes":{},"nodes":{}}]}`), "duplicate")
	reject(t, []byte(`{"x":`+strings.Repeat("[", 12)+strings.Repeat("]", 12)+"}"), "deeply nested")
	if _, err := evaluate("run", nil); err == nil {
		t.Fatal("unexpected command accepted")
	}
}
