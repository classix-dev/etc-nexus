package tests

import (
	"encoding/json"
	"fmt"
	"os"
	"sync"
	"testing"

	"github.com/ethereum/go-ethereum/common"
	"github.com/ethereum/go-ethereum/core"
	"github.com/ethereum/go-ethereum/core/rawdb"
	"github.com/ethereum/go-ethereum/core/state"
	"github.com/ethereum/go-ethereum/core/types"
	"github.com/ethereum/go-ethereum/core/vm"
)

type nexusInput struct {
	Case StateTest
	Post types.GenesisAlloc
}

type nexusObservation struct {
	Root, Rebuilt common.Hash
	Gas uint64
	Accounts types.GenesisAlloc
}

func observeState(input nexusInput) nexusObservation {
	test := input.Case
	test.json.Post = map[string][]stPostState{"ETC:Wasp": test.json.Post["Wasp"]}
	st, root, gas, err := test.RunNoVerify(test.Subtests()[0], vm.Config{}, false, rawdb.HashScheme)
	if err != nil {
		panic(err)
	}
	defer st.Close()
	db, err := state.New(root, st.StateDB.Database())
	if err != nil {
		panic(err)
	}
	alloc := make(types.GenesisAlloc)
	for _, group := range []types.GenesisAlloc{test.json.Pre, input.Post} {
		for a := range group {
			if !db.Exist(a) {
				continue
			}
			slots := make(map[common.Hash]common.Hash)
			for _, account := range []types.Account{test.json.Pre[a], input.Post[a]} {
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
	return nexusObservation{root, gen.ToBlock().Root(), gas, alloc}
}

func TestNexusObserve(t *testing.T) {
	var inputs []nexusInput
	if err := json.NewDecoder(os.Stdin).Decode(&inputs); err != nil || len(inputs) != 30 {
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
