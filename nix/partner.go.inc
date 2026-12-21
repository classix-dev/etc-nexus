	client, role := os.Getenv("CLIENT"), os.Getenv("ROLE")
	check(client == "getc" || client == "core-geth", "invalid client")
	check(role == "seed" || role == "sink", "invalid role")
	height := len(fixture.Blocks)
	port, other, number, head := "30312", "seed", 0, fixture.Root
	if role == "seed" {
		port, other, number, head, mode = "30311", "sink", height, fixture.Head, "full"
	}
	a := start("/tmp/go", port, mode, client)
	defer a.stop()
	check(a.head() == fixture.Root && a.peers() == 0, "incorrect genesis")
	if role == "seed" {
		for _, block := range fixture.Blocks {
			raw, err := hex.DecodeString(strings.TrimPrefix(block, "0x"))
			must(err)
			must(os.WriteFile("/tmp/block.rlp", raw, 0600))
			check(string(a.rpc("admin_importChain", []any{"/tmp/block.rlp"})) == "true", "import failed")
		}
	}
	check(a.head() == head, "starting head")
	fmt.Println("PAIR_START", role, fixture.Root, number, head)
	var info struct{ Enode string }
	must(json.Unmarshal(a.rpc("admin_nodeInfo", []any{}), &info))
	key, _, ok := strings.Cut(info.Enode, "@")
	check(ok && strings.HasPrefix(key, "enode://"), "no local id")
	local := strings.TrimPrefix(key, "enode://")
	check(len(local) == 128, "key length")
	must(os.WriteFile(role+".tmp", []byte(local), 0600))
	must(os.Rename(role+".tmp", role+".id"))
	var remote string
	for i := 0; i < 400; i++ {
		id, err := os.ReadFile(other+".id")
		if err == nil {
			remote = string(id)
			break
		}
		time.Sleep(50 * time.Millisecond)
	}
	_, err = hex.DecodeString(remote)
	must(err)
	check(len(remote) == 128 && remote != local, "remote id")
	if role == "sink" {
		check(string(a.rpc("admin_addPeer", []any{"enode://"+remote+"@127.0.0.1:30311"})) == "true", "loopback dial")
	}
	linked := false
	for i := 0; i < 380; i++ {
		if a.peers() == 1 && !linked {
			fmt.Println("PAIR_LINK", role)
			linked = true
		}
		if linked && a.head() == fixture.Head {
			var latest struct{ Hash, StateRoot string }
			must(json.Unmarshal(a.rpc("eth_getBlockByNumber", []any{"latest", false}), &latest))
			check(latest.Hash == fixture.Head && latest.StateRoot == fixture.State, "header mismatch")
			if role == "sink" {
				must(os.WriteFile("received", nil, 0600))
				time.Sleep(time.Second)
			}
			if _, err := os.Stat("received"); err == nil {
				fmt.Println("PAIR_DONE", role, fixture.Head, fixture.State)
				return
			}
		}
		time.Sleep(250 * time.Millisecond)
	}
	fmt.Println("PAIR_TIMEOUT", role, linked, a.head())
}
