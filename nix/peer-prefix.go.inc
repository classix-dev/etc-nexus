	// Import the exact prefix on the already running, unpeered SNAP follower.
	prefix, err := hex.DecodeString(f.Prefix)
	must(err)
	check(mode == "snap" && (f.Height == 7 || f.Height == 8), "unexpected prefix")
	must(os.WriteFile("/tmp/prefix.rlp", prefix, 0600))
	check(string(b.rpc("admin_importChain", []any{"/tmp/prefix.rlp"})) == "true", "prefix import failed")
	var at struct{ Hash, StateRoot, Number string }
	must(json.Unmarshal(a.rpc("eth_getBlockByNumber", []any{fmt.Sprintf("0x%x", f.Height), false}), &at))
	check(b.head() == at.Hash && at.StateRoot == f.PrefixRoot && a.peers()+b.peers() == 0, "prefix mismatch")
	fmt.Println("PREFIX", f.Height, at.Hash)
