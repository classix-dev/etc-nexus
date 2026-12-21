func main() {
	interfaces, err := net.Interfaces()
	must(err)
	check(len(interfaces) == 1 && interfaces[0].Name == "lo", "unexpected interface")
	var genesis json.RawMessage
	must(json.NewDecoder(os.Stdin).Decode(&genesis))
	must(os.WriteFile("/tmp/genesis.json", genesis, 0600))
	n := start("/tmp/node", "0", "full")
	defer n.stop()
	var block struct{ Hash, Number string }
	must(json.Unmarshal(n.rpc("eth_getBlockByNumber", []any{"0x0", false}), &block))
	check(block.Number == "0x0" && n.head() == block.Hash && n.peers() == 0, "unexpected head or peers")
	hash, err := hex.DecodeString(strings.TrimPrefix(block.Hash, "0x"))
	must(err)
	check(len(hash) == 32, "bad genesis hash")
	fmt.Println("GENESIS", block.Hash)
}
