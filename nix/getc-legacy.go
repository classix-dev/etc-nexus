package tests

import (
	"compress/gzip"
	"encoding/json"
	"fmt"
	"io"
	"os"
	"testing"

	"github.com/ethereum/go-ethereum/core/rawdb"
)

type legacyCase struct {
	ID string
	Network string
	Data json.RawMessage
}

func checkLegacy(c legacyCase) (status, detail string) {
	defer func() {
		if r := recover(); r != nil {
			status, detail = "review", fmt.Sprint(r)
		}
	}()
	var b BlockTest
	if err := json.Unmarshal(c.Data, &b); err != nil {
		return "review", err.Error()
	}
	if b.Network() != c.Network { return "review", "fork mismatch" }
	if _, ok := Forks[c.Network]; !ok { return "unsupported", c.Network }
	if err := b.Run(false, rawdb.HashScheme, true, nil, RunConfig{}, nil); err != nil {
		return "failed", err.Error()
	}
	return "passed", ""
}

// A fresh chain for each case. Keep one case in flight, including on replay.
func TestNexusLegacy(t *testing.T) {
	z, err := gzip.NewReader(os.Stdin)
	if err != nil { t.Fatal(err) }
	defer z.Close()
	d := json.NewDecoder(z)
	for i := 0; ; i++ {
		var c legacyCase
		if err := d.Decode(&c); err == io.EOF && i > 0 { break } else if err != nil { t.Fatal(err) }
		if len(c.ID) != 64 || i >= 512 { t.Fatal("invalid batch") }
		status, detail := checkLegacy(c)
		if len(detail) > 1024 { detail = detail[:1024] }
		row, err := json.Marshal([]string{c.ID,status,detail})
		if err != nil { t.Fatal(err) }
		fmt.Println("NEXUS",string(row))
	}
}
