package main

import (
	"archive/tar"
	"compress/gzip"
	"crypto/sha256"
	"encoding/json"
	"fmt"
	"io"
	"os"
	"testing"
)

// Nix supplies the pinned archive. Inspect a single member without unpacking
// any paths or importing execution-spec code.
func TestPinnedWaspFixture(t *testing.T) {
	path := os.Getenv("WASP_FIXTURES")
	if path == "" {
		t.Skip("set WASP_FIXTURES to the pinned fixtures.tar.gz for the archive check")
	}
	archive, err := os.Open(path)
	if err != nil {
		t.Fatal(err)
	}
	defer archive.Close()
	zip, err := gzip.NewReader(archive)
	if err != nil {
		t.Fatal(err)
	}
	defer zip.Close()
	reader := tar.NewReader(zip)
	fixture := output(t, "preview", nil)["fixture"].(object)
	for {
		entry, err := reader.Next()
		if err != nil {
			t.Fatalf("looking for %s: %v", fixture["path"], err)
		}
		if entry.Name != "fixtures/"+fixture["path"].(string) {
			continue
		}
		if entry.Typeflag != tar.TypeReg || entry.Size > 1<<20 {
			t.Fatal("unexpected fixture archive member")
		}
		break
	}
	raw, err := io.ReadAll(reader)
	if err != nil {
		t.Fatal(err)
	}
	if fmt.Sprintf("%x", sha256.Sum256(raw)) != fixture["sha256"] {
		t.Fatal("fixture digest changed")
	}
	type header struct {
		Hash, StateRoot, Number, BaseFeePerGas string
	}
	var cases map[string]struct {
		Network, SealEngine, LastBlockHash string
		GenesisBlockHeader                 header
		Blocks                             []struct {
			BlockHeader          header
			RLP, ExpectException string
		}
	}
	if err := json.Unmarshal(raw, &cases); err != nil {
		t.Fatal(err)
	}
	c, ok := cases[fixture["selector"].(string)]
	if !ok || c.Network != fixture["network"] || c.SealEngine != fixture["seal"] || len(c.Blocks) != 6 {
		t.Fatal("unexpected WASP transition")
	}
	for i, block := range c.Blocks {
		wantFee := ""
		if i+1 >= 5 {
			wantFee = "0x00"
		}
		if block.RLP == "" || block.ExpectException != "" || block.BlockHeader.BaseFeePerGas != wantFee ||
			block.BlockHeader.Number != fmt.Sprintf("0x%02x", i+1) {
			t.Fatalf("unexpected block %d", i+1)
		}
	}
	for name, header := range map[string]header{"genesis": c.GenesisBlockHeader, "tip": c.Blocks[5].BlockHeader} {
		node := fixture[name].(object)
		if header.Hash != node["head"] || header.StateRoot != node["state_root"] ||
			header.Number != fmt.Sprintf("0x%02x", int(node["height"].(float64))) {
			t.Fatalf("%s expectations differ from the WASP archive", name)
		}
	}
	if c.LastBlockHash != c.Blocks[5].BlockHeader.Hash {
		t.Fatal("fixture last block hash mismatch")
	}
}
