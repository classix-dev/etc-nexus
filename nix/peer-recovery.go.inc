const follower = "/tmp/b"

var stale = make(chan bool, 1)

type watch struct{ tail string }

func (w *watch) Write(data []byte) (int, error) {
	w.tail += string(data)
	if strings.Contains(w.tail, "missing trie node") {
		select {
		case stale <- true:
		default:
		}
		w.tail = ""
	}
	if len(w.tail) > 64 {
		w.tail = w.tail[len(w.tail)-64:]
	}
	return os.Stderr.Write(data)
}

func main() {
	interfaces, err := net.Interfaces()
	must(err)
	check(len(interfaces) == 1 && interfaces[0].Name == "lo", "unexpected interface")
	mode := os.Getenv("MODE")
	check(mode == "full" || mode == "snap", "bad mode")
	var fixture struct {
		fixtureState
		Blocks     []string
		Head string
	}
	must(json.NewDecoder(os.Stdin).Decode(&fixture))
	check(len(fixture.Blocks) == 6, "unexpected chain length")
	data, err := json.Marshal(fixture.Genesis)
	must(err)
	must(os.WriteFile("/tmp/genesis.json", data, 0600))
	a := start(false, "/tmp/a", "30311", "full")
	defer a.stop()
	b := start(false, follower, "30312", "snap")
	defer func() { b.stop() }()
	check(a.head() == fixture.Root && b.head() == fixture.Root && a.peers() == 0 && b.peers() == 0, "genesis mismatch or unexpected peers")
	for _, block := range fixture.Blocks {
		data, err := hex.DecodeString(strings.TrimPrefix(block, "0x"))
		must(err)
		must(os.WriteFile("/tmp/block.rlp", data, 0600))
		check(string(a.rpc("admin_importChain", []any{"/tmp/block.rlp"})) == "true", "import failed")
	}
	check(a.head() == fixture.Head && b.head() == fixture.Root, "incorrect starting heads")
	var info struct{ Enode string }
	must(json.Unmarshal(a.rpc("admin_nodeInfo", []any{}), &info))
	key, _, ok := strings.Cut(info.Enode, "@")
	check(ok && strings.HasPrefix(key, "enode://"), "no peer address")
	check(string(b.rpc("admin_addPeer", []any{key + "@127.0.0.1:30311"})) == "true", "loopback dial rejected")
	select {
	case <-stale:
	case <-time.After(30 * time.Second):
		panic("missing baseline failure")
	}
	for i := 0; i < 100 && b.peers() != 0; i++ {
		time.Sleep(50 * time.Millisecond)
	}
	check(b.peers() == 0 && b.head() == fixture.Root, "unexpected baseline")
	must(b.proc.Process.Signal(os.Interrupt))
	done := make(chan error, 1)
	go func() { done <- b.proc.Wait() }()
	select {
	case err := <-done:
		must(err)
	case <-time.After(10 * time.Second):
		panic("shutdown timeout")
	}
	check(len(stale) == 0, "duplicate failure")
	fmt.Println("RESTART", mode)
	b = start(true, follower, "30312", mode)
	check(b.head() == fixture.Root && b.peers() == 0, "unexpected restart")
	check(string(b.rpc("admin_addPeer", []any{key + "@127.0.0.1:30311"})) == "true", "redial rejected")
	for i := 0; i < 300; i++ {
		select {
		case <-stale:
			fmt.Println("STALE_AGAIN", mode)
			return
		case <-time.After(100 * time.Millisecond):
		}
		if a.peers() == 1 && b.peers() == 1 && b.head() == fixture.Head {
			check(a.verify(fixture.fixtureState) == fixture.Head && b.verify(fixture.fixtureState) == fixture.Head, "head mismatch")
			fmt.Println("RECOVERED", mode, fixture.Head)
			return
		}
	}
	panic("recovery timeout")
}
