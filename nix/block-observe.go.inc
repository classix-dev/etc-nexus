package tests

import (
	"encoding/json"
	"fmt"
	"os"
	"sync"
	"context"
	"github.com/ethereum/go-ethereum/consensus/etc"
	"testing"

	"github.com/ethereum/go-ethereum/common"
	"github.com/ethereum/go-ethereum/core"
	"github.com/ethereum/go-ethereum/core/rawdb"
	"github.com/ethereum/go-ethereum/core/state"
	"github.com/ethereum/go-ethereum/core/types"
	"github.com/ethereum/go-ethereum/core/vm"
)

type nexusInput = BlockTest

type nexusObservation struct {
	Root, Rebuilt common.Hash
	Gas uint64
	Receipts []uint64
	Hash common.Hash
	Accounts types.GenesisAlloc
}

func observeState(input nexusInput) nexusObservation {
	config := Forks["ETC:Wasp"]
	spec := genesisFromHeader(config, &input.json.Genesis, input.json.Pre)
	chain, err := core.NewBlockChain(rawdb.NewMemoryDatabase(), spec, etc.NewFaker(config),
		&core.BlockChainConfig{StateScheme: rawdb.HashScheme, TxLookupLimit: -1})
	if err != nil {
		panic(err)
	}
	defer chain.Stop()
	block, _, err := input.json.Blocks[0].decode(false)
	if err != nil || input.json.Network != "Wasp" || len(input.json.Blocks) != 1 ||
		chain.Genesis().Hash() != block.ParentHash() || block.Hash() != common.Hash(input.json.BestBlock) {
		panic("wrong chain")
	}
	st, err := chain.State()
	if err != nil {
		panic(err)
	}
	result, err := core.NewStateProcessor(chain).Process(context.Background(), block, st, nil, nil, vm.Config{}, nil, nil)
	if err != nil {
		panic(err)
	}
	var receipts []uint64
	for _, receipt := range result.Receipts {
		receipts = append(receipts, receipt.CumulativeGasUsed)
	}
	root, err := st.Commit(config.Rules(block.Number(), false, block.Time()), block.NumberU64())
	if err != nil {
		panic(err)
	}
	db, err := state.New(root, st.Database())
	if err != nil {
		panic(err)
	}
	alloc := make(types.GenesisAlloc)
	for _, group := range []types.GenesisAlloc{input.json.Pre, input.json.Post} {
		for a := range group {
			if !db.Exist(a) {
				continue
			}
			slots := make(map[common.Hash]common.Hash)
			for _, account := range []types.Account{input.json.Pre[a], input.json.Post[a]} {
				for key := range account.Storage {
					if val := db.GetState(a, key); val != (common.Hash{}) {
						slots[key] = val
					}
				}
			}
			alloc[a] = types.Account{Balance: db.GetBalance(a).ToBig(), Nonce: db.GetNonce(a), Code: db.GetCode(a), Storage: slots}
		}
	}
	if db.Error() != nil {
		panic(db.Error())
	}
	gen := core.Genesis{Alloc: alloc}
	return nexusObservation{root, gen.ToBlock().Root(), result.GasUsed, receipts, block.Hash(), alloc}
}

func TestNexusObserve(t *testing.T) {
	var inputs []nexusInput
	if err := json.NewDecoder(os.Stdin).Decode(&inputs); err != nil || len(inputs) != 32 {
		t.Fatal("invalid inputs", err)
	}
	out := make([]nexusObservation, len(inputs))
	var wg sync.WaitGroup
	for i := range inputs {
		wg.Add(1)
		go func(i int) {
			defer wg.Done()
			out[i] = observeState(inputs[i])
		}(i)
	}
	wg.Wait()
	data, err := json.Marshal(out)
	if err != nil {
		t.Fatal(err)
	}
	fmt.Println("OBSERVED", string(data))
}
