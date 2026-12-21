package downloader

import (
	"flag"
	"fmt"
	"os"
	"testing"

	"github.com/ethereum/go-ethereum/core/rawdb"
	"github.com/ethereum/go-ethereum/eth/protocols/eth"
)

func TestMain(m *testing.M) {
	flag.Parse()
	if err := flag.Set("test.run", "^TestNexusPivot$"); err != nil { panic(err) }
	os.Exit(m.Run())
}

func TestNexusPivot(t *testing.T) {
	legacyChains()
	for _, height := range []int{1, 6, 63, 64, 65, 66, 128, 257} {
		for _, delayed := range []bool{false, true} {
			t.Run(fmt.Sprintf("%d/%t", height, delayed), func(t *testing.T) {
				t.Parallel()
				tester := newLegacyTester(t, SnapSync)
				defer tester.terminate()
				if tester.chain.TrieDB().Scheme() != rawdb.PathScheme { t.Fatal("wrong storage") }
				tester.downloader.nexusDelayed = delayed
				chain := legacyChainBase.shorten(height+1)
				tester.newLegacyPeer("peer", eth.ETH69, chain.blocks[1:])
				err := tester.legacySync("peer", nil, SnapSync)
				head := tester.chain.CurrentBlock()
				t.Logf("PIVOT height=%d delayed=%t head=%d error=%v", height, delayed, head.Number, err)
				if err != nil { return }
				assertLegacyHead(t, tester, chain)
				pivot := rawdb.ReadLastPivotNumber(tester.db)
				if height > 64 {
					if pivot == nil || *pivot != uint64(height-64) { t.Fatal("wrong pivot") }
				} else if pivot != nil { t.Fatal("unexpected pivot") }
				reader, err := tester.chain.TrieDB().NodeReader(head.Root)
				if err != nil { t.Fatal(err) }
				node, err := reader.Node([32]byte{}, nil, head.Root)
				if err != nil || len(node)==0 { t.Fatal("unreadable head", err) }
				t.Logf("VERIFIED height=%d delayed=%t",height,delayed)
			})
		}
	}
}
