type fixtureState struct {
	Genesis json.RawMessage
	Chain, Root string
	Header map[string]string
	Reads []struct {
		Method, Expected string
		Args []any
	}
}

func (n node) verify(f fixtureState) string {
	var header map[string]json.RawMessage
	must(json.Unmarshal(n.rpc("eth_getBlockByNumber", []any{"latest", false}), &header))
	for field, want := range f.Header {
		check(string(header[field]) == fmt.Sprintf("%q", want), field+" mismatch")
	}
	for i, read := range f.Reads {
		got := n.rpc(read.Method, read.Args)
		check(string(got) == fmt.Sprintf("%q", read.Expected), fmt.Sprintf("%s mismatch at read %d", read.Method, i))
	}
	fmt.Println("VERIFIED", n.dir, len(f.Reads))
	return n.head()
}

func main() {
	interfaces, err := net.Interfaces()
	must(err)
	check(len(interfaces) == 1 && interfaces[0].Name == "lo", "unexpected interface")
	mode := os.Getenv("MODE")
	check(mode == "full" || mode == "snap", "bad mode")
	var f fixtureState
	must(json.NewDecoder(os.Stdin).Decode(&f))
	check(len(f.Reads) == 985 && len(f.Header) == 4, "unexpected fixture")
	must(os.WriteFile("/tmp/genesis.json", f.Genesis, 0600))
	a := start("/tmp/a", "30311", "full")
	defer a.stop()
	b := start("/tmp/b", "30312", mode)
	defer b.stop()
	check(a.head() == f.Root && b.head() == f.Root && a.peers()+b.peers() == 0, "unexpected genesis or peers")
	data, err := hex.DecodeString(f.Chain)
	must(err)
	must(os.WriteFile("/tmp/block.rlp", data, 0600))
	check(string(a.rpc("admin_importChain", []any{"/tmp/block.rlp"})) == "true", "import failed")
	head := a.verify(f)
	check(head != f.Root && b.head() == f.Root, "wrong starting heads")
	var info struct{ Enode string }
	must(json.Unmarshal(a.rpc("admin_nodeInfo", []any{}), &info))
	key, _, ok := strings.Cut(info.Enode, "@")
	check(ok && strings.HasPrefix(key, "enode://"), "no peer address")
	check(string(b.rpc("admin_addPeer", []any{key + "@127.0.0.1:30311"})) == "true", "dial rejected")
	for i := 0; i < 450; i++ {
		if a.peers() == 1 && b.peers() == 1 && b.head() == head {
			check(b.verify(f) == head && a.head() == head, "head changed")
			fmt.Println("SYNCED", mode, head)
			return
		}
		time.Sleep(200 * time.Millisecond)
	}
	panic("peer convergence timed out")
}
