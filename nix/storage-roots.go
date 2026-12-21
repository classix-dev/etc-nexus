// Reconstruct fixture state roots from complete account snapshots in memory.
package main

import (
	"encoding/json"
	"os"
	"sync"

	"github.com/ethereum/go-ethereum/core"
	"github.com/ethereum/go-ethereum/core/types"
)

func main() {
	var snapshots []types.GenesisAlloc
	if err := json.NewDecoder(os.Stdin).Decode(&snapshots); err != nil {
		panic(err)
	}
	if len(snapshots) == 0 || len(snapshots) > 4096 {
		panic("unexpected inventory")
	}
	out := make([]string, len(snapshots))
	var workers sync.WaitGroup
	jobs := make(chan int)
	for i := 0; i < 12; i++ {
		workers.Add(1)
		go func() {
			defer workers.Done()
			for j := range jobs {
				gen := core.Genesis{Alloc: snapshots[j]}
				out[j] = gen.ToBlock().Root().Hex()
			}
		}()
	}
	for i := range snapshots {
		jobs <- i
	}
	close(jobs)
	workers.Wait()
	if err := json.NewEncoder(os.Stdout).Encode(out); err != nil {
		panic(err)
	}
}
