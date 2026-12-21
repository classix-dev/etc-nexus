	if input.Clear != nil {
		addr := *input.Clear
		before := input.Case.json.Pre[addr]
		if before.Nonce != 0 || len(before.Code) != 0 || len(before.Storage) == 0 {
			panic("unexpected candidate")
		}
		st.SetStorage(addr, nil)
		if st.GetBalance(addr).ToBig().Cmp(before.Balance) != 0 {
			panic("balance changed")
		}
	}
