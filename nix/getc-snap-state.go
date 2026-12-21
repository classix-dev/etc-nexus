package core

import (
	"flag"
	"math/big"
	"os"
	"strings"
	"testing"

	"github.com/ethereum/go-ethereum/common"
	"github.com/ethereum/go-ethereum/consensus/ethash"
	"github.com/ethereum/go-ethereum/core/rawdb"
	"github.com/ethereum/go-ethereum/core/types"
	"github.com/ethereum/go-ethereum/params"
)

func TestMain(m *testing.M) {
	flag.Parse()
	if err := flag.Set("test.run", "^TestNexusSnapState$"); err != nil {
		panic(err)
	}
	os.Exit(m.Run())
}

func TestNexusSnapState(t *testing.T) {
	genesis := &Genesis{
		Config: params.AllEthashProtocolChanges,
		BaseFee: big.NewInt(params.InitialBaseFee),
		Alloc: types.GenesisAlloc{common.Address{1}: {Balance: big.NewInt(12345)}},
	}
	engine := ethash.NewFaker()
	db, blocks, _ := GenerateChainWithGenesis(genesis, engine, 6, nil)
	t.Cleanup(func() { db.Close() })
	for _, scheme := range []string{rawdb.PathScheme, rawdb.HashScheme} {
		for _, phase := range []string{"baseline", "start", "complete"} {
			t.Run(scheme+"/"+phase, func(t *testing.T) {
				t.Parallel()
				chain, err := NewBlockChain(rawdb.NewMemoryDatabase(), genesis, ethash.NewFaker(), DefaultConfig().WithStateScheme(scheme))
				if err != nil {
					t.Fatal(err)
				}
				defer chain.Stop()
				h := chain.CurrentBlock()
				if !chain.HasState(h.Root) || h.Hash() != blocks[0].ParentHash() {
					t.Fatal("genesis")
				}
				if phase != "baseline" {
					if err := chain.SnapSyncStart(); err != nil {
						t.Fatal(err)
					}
				}
				if phase == "complete" {
					if err := chain.SnapSyncComplete(h.Hash(), false); err != nil {
						t.Fatal(err)
					}
				}
				available := chain.HasState(h.Root)
				reader, err := chain.TrieDB().NodeReader(h.Root)
				if !available || err != nil {
					t.Fatal("reader unavailable", err)
				}
				node, readErr := reader.Node(common.Hash{}, nil, h.Root)
				t.Logf("ROOT %s %s bytes=%d err=%v", scheme, phase, len(node), readErr)
				_, err = chain.InsertChain(blocks)
				head := chain.CurrentBlock()
				t.Logf("STATE %s %s available=%t head=%d err=%v", scheme, phase, available, head.Number, err)
				if scheme == rawdb.PathScheme && phase == "start" {
					if readErr == nil || !strings.Contains(readErr.Error(), "layer stale") || len(node) != 0 || err == nil || !strings.Contains(err.Error(), "layer stale") || head.Hash() != h.Hash() {
						t.Fatal("expected inaccessible state")
					}
				} else if readErr != nil || len(node) == 0 || err != nil || head.Hash() != blocks[5].Hash() {
					t.Fatal("control")
				}
			})
		}
	}
}
