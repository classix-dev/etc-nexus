package ethtest

import (
	"fmt"
	"testing"

	"github.com/ethereum/go-ethereum/common"
	"github.com/ethereum/go-ethereum/core"
	"github.com/ethereum/go-ethereum/core/types"
	"github.com/ethereum/go-ethereum/eth/protocols/eth"
	"github.com/ethereum/go-ethereum/rlp"
)

var measuredChain *core.BlockChain

func TestReceiptSize(t *testing.T) {
	jwtPath, _, err := makeJWTSecret(t)
	if err != nil {
		t.Fatal(err)
	}
	stack, err := runGeth("./testdata", jwtPath, eth.ETH68)
	if err != nil {
		t.Fatal(err)
	}
	defer stack.Close()
	if measuredChain.CurrentBlock().Number.Uint64() != 500 {
		t.Fatal("wrong head")
	}
	var hashes []common.Hash
	var numbers []int
	for i := 2; i <= 500; i++ {
		h := measuredChain.GetHeaderByNumber(uint64(i))
		if h.ReceiptHash != types.EmptyRootHash {
			hashes = append(hashes, h.Hash())
			numbers = append(numbers, i)
		}
	}
	if len(hashes) < 166 {
		t.Fatal("missing blocks")
	}
	response := eth.ServiceGetReceiptsQuery68(measuredChain, hashes[:166])
	packet := eth.ReceiptsRLPPacket{RequestId: 1<<63, ReceiptsRLPResponse: response}
	raw, err := rlp.EncodeToBytes(&packet)
	if err != nil {
		t.Fatal(err)
	}
	for i, item := range response {
		fmt.Println("ITEM", numbers[i], len(item))
	}
	fmt.Println("TOTAL", len(response), len(raw))
}
