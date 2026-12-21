// A single-client Hive simulation API for the pinned consensus-wasp binary.
// All processes share one ephemeral, network-none container. No Docker socket.
package main

import (
	"context"
	"encoding/json"
	"fmt"
	"io"
	"net"
	"net/http"
	"os"
	"os/exec"
	"strconv"
	"strings"
	"sync"
	"time"
)

func must(err error) {
	if err != nil {
		panic(err)
	}
}
func check(ok bool, what string) {
	if !ok {
		panic(what)
	}
}

type controller struct {
	sync.Mutex
	names                           map[int]string
	active                          int
	in                              *json.Encoder
	out                             *json.Decoder
	heads                           [2]string
	genesis, latest, loader, broken bool
}

func (c *controller) start(r *http.Request, id int) {
	check(c.active == 0 && id > 1 && c.names[id] != "", "unexpected start")
	c.active = id
	c.genesis, c.latest = false, false
	must(r.ParseMultipartForm(32 << 20))
	defer r.MultipartForm.RemoveAll()
	var cfg struct {
		Client      string
		Environment map[string]string
	}
	must(json.Unmarshal([]byte(r.FormValue("config")), &cfg))
	h := cfg.Environment["HIVE_ETC_WASP_BLOCK"]
	check(cfg.Client == "retc" && cfg.Environment["HIVE_CHAIN_ID"] == "61" && (h == "0" || h == "5"), "invalid chain")
	check(cfg.Environment["HIVE_SKIP_POW"] == "1" && cfg.Environment["HIVE_ETC_SPIRAL_BLOCK"] == "0", "unexpected rules")
	network := "Wasp"
	if h == "5" {
		network = "SpiralToWaspAt5"
	}
	var genesis map[string]json.RawMessage
	blocks := []string{}
	for i := 0; i < len(r.MultipartForm.File); i++ {
		key := fmt.Sprintf("/blocks/%04d.rlp", i)
		if i == 0 {
			key = "/genesis.json"
		}
		check(len(r.MultipartForm.File[key]) == 1, "missing or duplicate input")
		f, _, err := r.FormFile(key)
		must(err)
		data, err := io.ReadAll(f)
		must(err)
		must(f.Close())
		if i == 0 {
			must(json.Unmarshal(data, &genesis))
			genesis["config"] = json.RawMessage(`{"chainId":61}`)
		} else {
			blocks = append(blocks, fmt.Sprintf("0x%x", data))
		}
	}
	must(c.in.Encode(map[string]any{"network": network, "genesis": genesis, "blocks": blocks}))
	c.heads = [2]string{}
	must(c.out.Decode(&c.heads))
}
func (c *controller) ServeHTTP(w http.ResponseWriter, r *http.Request) {
	c.Lock()
	defer c.Unlock()
	defer func() {
		if e := recover(); e != nil {
			c.broken = true
			fmt.Fprintln(os.Stderr, e)
			http.Error(w, fmt.Sprint(e), 500)
		}
	}()
	reply := func(x any) { must(json.NewEncoder(w).Encode(x)) }
	p := r.URL.Path
	switch {
	case p == "/" && r.Method == "POST" && r.Host == "127.0.0.1:8545":
		var req struct {
			Method string
			ID     json.RawMessage
			Params []json.RawMessage
		}
		must(json.NewDecoder(r.Body).Decode(&req))
		check(c.active > 1 && req.Method == "eth_getBlockByNumber" && len(req.Params) == 2 && string(req.Params[1]) == "false", "wrong RPC")
		tag := string(req.Params[0])
		idx := 0
		if tag == `"latest"` {
			c.latest = true
			idx = 1
		} else {
			check(tag == `"0x0"`, "bad tag")
			c.genesis = true
		}
		reply(map[string]any{"id": req.ID, "jsonrpc": "2.0", "result": map[string]string{"hash": c.heads[idx]}})
	case r.Method == "GET" && p == "/clients":
		fmt.Fprint(w, `[{"name":"retc","meta":{"roles":["etc-wasp"]}}]`)
	case r.Method == "POST" && p == "/testsuite":
		var suite struct{ Name string }
		must(json.NewDecoder(r.Body).Decode(&suite))
		check(suite.Name == "consensus-wasp", "wrong suite")
		reply(1)
	case r.Method == "DELETE" && p == "/testsuite/1":
		reply(true)
	case r.Method == "POST" && p == "/testsuite/1/test":
		var t struct{ Name string }
		must(json.NewDecoder(r.Body).Decode(&t))
		id := len(c.names) + 1
		c.names[id] = t.Name
		reply(id)
	case r.Method == "POST" && strings.HasPrefix(p, "/testsuite/1/test/"):
		id, err := strconv.Atoi(strings.Split(p, "/")[4])
		must(err)
		if strings.HasSuffix(p, "/node") {
			c.start(r, id)
			reply(map[string]string{"id": "retc", "ip": "127.0.0.1"})
			return
		}
		var result struct {
			Pass    bool
			Details string
		}
		must(json.NewDecoder(r.Body).Decode(&result))
		if id != 1 {
			check(c.active == id && c.genesis, "unverified result")
			fmt.Println("NEXUS_HIVE", toJSON(map[string]any{"name": c.names[id], "pass": result.Pass, "details": result.Details, "genesis": c.heads[0], "latest": c.heads[1], "checkedLatest": c.latest}))
			c.active = 0
		} else {
			c.loader = result.Pass
		}
		reply(true)
	default:
		http.Error(w, "unsupported", 404)
	}
}
func toJSON(v any) string { b, err := json.Marshal(v); must(err); return string(b) }
func main() {
	must(os.Chdir("/tmp"))
	node := exec.Command("/import")
	node.Stderr = os.Stderr
	in, err := node.StdinPipe()
	must(err)
	out, err := node.StdoutPipe()
	must(err)
	must(node.Start())
	c := &controller{names: map[int]string{}, in: json.NewEncoder(in), out: json.NewDecoder(out)}
	rpc, err := net.Listen("tcp", "127.0.0.1:8545")
	must(err)
	go http.Serve(rpc, c)
	listener, err := net.Listen("tcp", "127.0.0.1:0")
	must(err)
	go http.Serve(listener, c)
	ctx, cancel := context.WithTimeout(context.Background(), 155*time.Second)
	defer cancel()
	sim := exec.CommandContext(ctx, "/simulator")
	sim.Env = append(os.Environ(), "HIVE_SIMULATOR=http://"+listener.Addr().String(), "TESTPATH=/cases", "HIVE_TEST_PATTERN=^consensus-wasp$/.*")
	sim.Stdout = os.Stderr
	sim.Stderr = os.Stderr
	must(sim.Run())
	c.Lock()
	defer c.Unlock()
	must(in.Close())
	must(node.Wait())
	check(!c.broken && c.loader && c.active == 0 && len(c.names) > 1, "incomplete")
	fmt.Println("NEXUS_LOADER_OK")
}
