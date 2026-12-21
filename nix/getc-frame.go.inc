package state

import (
	"github.com/ethereum/go-ethereum/common"
	"github.com/ethereum/go-ethereum/core/types"
)

// Diagnostic only. Preserve the original object across a reverted creation.
// SetStorage journals creation of the replacement after this restore entry.
type nexusRestore struct {
	old *stateObject
}

func (r nexusRestore) revert(s *StateDB) {
	delete(s.stateObjectsDestruct, r.old.address)
	s.setStateObject(r.old)
}

func (r nexusRestore) mutation() (common.Address, journalMutationKind, bool) {
	return common.Address{}, 0, false
}

func (r nexusRestore) copy() journalEntry {
	panic("unexpected state copy during frame diagnostic")
}

func (s *StateDB) nexusReset(addr common.Address) {
	old := s.getStateObject(addr)
	if old.data.Root == types.EmptyRootHash || old.data.Root == (common.Hash{}) {
		return
	}
	if old.data.Nonce != 0 || len(old.Code()) != 0 || s.stateObjectsDestruct[addr] != nil {
		panic("unexpected creation target")
	}
	s.journal.append(nexusRestore{old})
	s.SetStorage(addr, nil)
}
