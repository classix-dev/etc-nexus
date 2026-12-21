// Six-block or 257-block Getc and Core-Geth interoperability check in one fresh network-none container.
// No discovery or external RPC. Only dial an explicit loopback enode.
package main

import (
	"encoding/hex"
	"encoding/json"
	"fmt"
	"github.com/ethereum/go-ethereum/tests"
	"net"
	"os"
	"os/exec"
	"strings"
	"time"
)

func must(err error) {
	if err != nil {
		panic(err)
	}
}
func check(ok bool, msg string) {
	if !ok {
		panic(msg)
	}
}

type node struct {
	dir  string
	proc *exec.Cmd
}

func (n node) rpc(method string, args []any) json.RawMessage {
	conn, err := net.DialTimeout("unix", n.dir+"/node.ipc", 2*time.Second)
	must(err)
	defer conn.Close()
	must(conn.SetDeadline(time.Now().Add(10 * time.Second)))
	must(json.NewEncoder(conn).Encode(map[string]any{"jsonrpc": "2.0", "id": 1, "method": method, "params": args}))
	var resp struct {
		Result json.RawMessage
		Error  json.RawMessage
	}
	must(json.NewDecoder(conn).Decode(&resp))
	check(len(resp.Error) == 0, method+": "+string(resp.Error))
	return resp.Result
}
func (n node) head() string {
	var header struct{ Hash string }
	must(json.Unmarshal(n.rpc("eth_getBlockByNumber", []any{"latest", false}), &header))
	return header.Hash
}
func (n node) stop() { n.proc.Process.Kill(); n.proc.Wait() }
func (n node) peers() int {
	var peers []struct {
		Network   struct{ RemoteAddress string }
		Protocols map[string]any
	}
	must(json.Unmarshal(n.rpc("admin_peers", []any{}), &peers))
	check(len(peers) <= 1, "unexpected peers")
	for _, p := range peers {
		host, _, err := net.SplitHostPort(p.Network.RemoteAddress)
		must(err)
		check(host == "127.0.0.1" && p.Protocols["eth"] != nil, "unexpected peer")
	}
	return len(peers)
}
func start(dir, port, mode, client string) node {
	must(os.Mkdir(dir, 0700))
	// Core-Geth reserves one outbound slot. Allow one inbound connection too.
	// Only the designated loopback peer is dialed and accepted by the test.
	args := []string{"--datadir=" + dir, "--networkid=61921712", "--nodiscover", "--bootnodes=", "--discovery.dns=", "--netrestrict=127.0.0.0/8", "--nat=none", "--port=" + port, "--maxpeers=2", "--authrpc.port=0", "--ipcpath=" + dir + "/node.ipc", "--fakepow.poisson", "--syncmode=" + mode, "--cache=128", "--verbosity=3"}
	binary := os.Getenv("CORE_GETH")
	if client == "getc" {
		binary = os.Getenv("GETC")
		for i, flag := range args {
			if flag == "--fakepow.poisson" {
				args[i] = "--fakepow"
			}
		}
	}
	run := func(extra ...string) *exec.Cmd {
		return exec.Command(binary, append(args, extra...)...)
	}
	if out, err := run("init", "/tmp/"+client+".json").CombinedOutput(); err != nil {
		panic(string(out))
	}
	n := node{dir, run()}
	n.proc.Stderr = os.Stderr
	must(n.proc.Start())
	for i := 0; i < 500; i++ {
		if _, err := os.Stat(dir + "/node.ipc"); err == nil {
			return n
		}
		time.Sleep(20 * time.Millisecond)
	}
	n.stop()
	panic("no IPC")
}
func main() {
	interfaces, err := net.Interfaces()
	must(err)
	check(len(interfaces) == 1 && interfaces[0].Name == "lo", "unexpected interface")
	mode := os.Getenv("MODE")
	check(mode == "full" || mode == "snap", "bad mode")
	var fixture struct {
		Genesis    map[string]any
		Blocks     []string
		Root, Head, State string
	}
	must(json.NewDecoder(os.Stdin).Decode(&fixture))
	check(len(fixture.Blocks) == 6 || len(fixture.Blocks) == 257, "unexpected chain length")
	fork := "ETC_Wasp"
	if len(fixture.Blocks) == 6 {
		fork = "ETC_SpiralToWaspAt5"
	}
	chain := tests.Forks[fork]
	check(chain != nil && chain.GetChainID().Uint64() == 61, "missing ECES configuration")
	getc, err := json.Marshal(fixture.Genesis)
	must(err)
	must(os.WriteFile("/tmp/getc.json", getc, 0600))
	fixture.Genesis["config"] = chain
	data, err := json.Marshal(fixture.Genesis)
	must(err)
	must(os.WriteFile("/tmp/core-geth.json", data, 0600))
	source := os.Getenv("SOURCE")
	check(source == "getc" || source == "core-geth", "invalid source")
	target := "getc"
	if source == "getc" {
		target = "core-geth"
	}
	a := start("/tmp/a", "30311", "full", source)
	defer a.stop()
	b := start("/tmp/b", "30312", mode, target)
	defer b.stop()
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
	connected := false
	for i := 0; i < 450; i++ {
		if a.peers() == 1 && b.peers() == 1 {
			if !connected {
				fmt.Println("ETH_CONNECTED", mode)
				connected = true
			}
			if b.head() == fixture.Head && a.head() == fixture.Head {
				for _, peer := range []node{a, b} {
					var latest struct{ Hash, StateRoot string }
					must(json.Unmarshal(peer.rpc("eth_getBlockByNumber", []any{"latest", false}), &latest))
					check(latest.Hash == fixture.Head && latest.StateRoot == fixture.State, "header mismatch")
				}
				fmt.Println("SYNCED", source, target, mode, fixture.Head, fixture.State)
				return
			}
		}
		time.Sleep(200 * time.Millisecond)
	}
	panic("peer convergence timed out")
}
