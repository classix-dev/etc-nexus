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
	"path/filepath"
	"regexp"
	"sort"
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
	names   map[int]string
	active  int
	node    *exec.Cmd
	done    chan error
	ready   bool
	imports string
}

func (c *controller) stop() {
	if c.node != nil {
		c.node.Process.Kill()
		<-c.done
		c.node = nil
	}
	must(os.RemoveAll("/tmp/db"))
}
func (c *controller) start(r *http.Request, id int) {
	check(c.node == nil && c.active == 0 && id > 1 && c.names[id] != "", "unexpected start")
	c.active = id
	c.ready = false
	c.imports = ""
	must(r.ParseMultipartForm(32 << 20))
	defer r.MultipartForm.RemoveAll()
	var cfg struct {
		Client      string
		Environment map[string]string
	}
	must(json.Unmarshal([]byte(r.FormValue("config")), &cfg))
	h := cfg.Environment["HIVE_ETC_WASP_BLOCK"]
	check(cfg.Client == "getc" && cfg.Environment["HIVE_CHAIN_ID"] == "61" && (h == "0" || h == "5"), "invalid chain")
	must(os.Mkdir("/tmp/db", 0700))
	var blocks []string
	var genesis map[string]json.RawMessage
	for path := range r.MultipartForm.File {
		f, _, err := r.FormFile(path)
		must(err)
		data, err := io.ReadAll(f)
		must(err)
		f.Close()
		if path == "/genesis.json" {
			must(json.Unmarshal(data, &genesis))
			continue
		}
		check(regexp.MustCompile(`^/blocks/[0-9]+\.rlp$`).MatchString(path), "unexpected input")
		dest := "/tmp/db/" + filepath.Base(path)
		must(os.WriteFile(dest, data, 0600))
		blocks = append(blocks, dest)
	}
	// Mirrors tests/spec_etc_test.go. Fixture chain ID and private network ID differ.
	genesis["config"] = json.RawMessage(`{"chainId":61,"ethash":{},"homesteadBlock":0,"eip150Block":0,"eip155Block":0,"eip158Block":0,"ecip1010Transition":0,"ecip1010Length":2000000,"ecip1017Block":0,"ecip1017EraRounds":5000000,"ecip1041Block":0,"byzantiumBlock":0,"constantinopleBlock":0,"petersburgBlock":0,"istanbulBlock":0,"ecip1099Block":0,"berlinBlock":0,"londonBlock":0,"spiralBlock":0,"waspBlock":` + h + `}`)
	data, err := json.Marshal(genesis)
	must(err)
	must(os.WriteFile("/tmp/db/genesis.json", data, 0600))
	sort.Strings(blocks)
	options := []string{"--datadir=/tmp/db", "--networkid=61921711", "--nodiscover", "--bootnodes=", "--discovery.dns=", "--nat=none", "--netrestrict=127.0.0.0/8", "--maxpeers=0", "--port=0", "--ipcpath=/tmp/db/rpc.ipc", "--cache=128", "--verbosity=2", "--state.scheme=hash", "--syncmode=full"}
	if cfg.Environment["HIVE_SKIP_POW"] == "1" {
		options = append(options, "--fakepow")
	}
	run := func(args ...string) *exec.Cmd { return exec.Command(os.Getenv("GETC"), append(options, args...)...) }
	if out, err := run("init", "/tmp/db/genesis.json").CombinedOutput(); err != nil {
		panic(string(out))
	}
	c.node = run("--http", "--http.addr=127.0.0.1", "--http.port=8545", "--http.api=eth", "--authrpc.addr=127.0.0.1")
	c.node.Stderr = os.Stderr
	must(c.node.Start())
	c.done = make(chan error, 1)
	go func(cmd *exec.Cmd) { c.done <- cmd.Wait() }(c.node)
	for i := 0; i < 1500; i++ {
		select {
		case <-c.done:
			c.node = nil
			panic("node exited before RPC")
		default:
		}
		conn, err := net.DialTimeout("tcp", "127.0.0.1:8545", time.Second)
		if err == nil {
			conn.Close()
			// The CLI import path constructs its own engine without the fixture
			// settings. Import through the running node's local IPC instead.
			ipc, err := net.DialTimeout("unix", "/tmp/db/rpc.ipc", time.Second)
			must(err)
			defer ipc.Close()
			must(ipc.SetDeadline(time.Now().Add(90 * time.Second)))
			decoder := json.NewDecoder(ipc)
			for i, block := range blocks {
				must(json.NewEncoder(ipc).Encode(map[string]any{"jsonrpc": "2.0", "id": i + 1, "method": "admin_importChain", "params": []string{block}}))
				var reply struct {
					ID     int
					Result bool
					Error  *struct {
						Code    int
						Message string
					}
				}
				must(decoder.Decode(&reply))
				check(reply.ID == i+1, "wrong IPC response")
				if !reply.Result {
					check(reply.Error != nil && reply.Error.Code != -32601, "import unavailable")
					c.imports += fmt.Sprintf("%d: %.512s\n", i+1, reply.Error.Message)
				}
			}
			c.ready = true
			return
		}
		time.Sleep(10 * time.Millisecond)
	}
	panic("RPC unavailable")
}

func (c *controller) ServeHTTP(w http.ResponseWriter, r *http.Request) {
	c.Lock()
	defer c.Unlock()
	defer func() {
		if e := recover(); e != nil {
			fmt.Fprintln(os.Stderr, e)
			http.Error(w, fmt.Sprint(e), 500)
		}
	}()
	reply := func(x any) { must(json.NewEncoder(w).Encode(x)) }
	p := r.URL.Path
	switch {
	case r.Method == "GET" && p == "/clients":
		fmt.Fprint(w, `[{"name":"getc","meta":{"roles":["etc-wasp"]}}]`)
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
			reply(map[string]string{"id": "getc", "ip": "127.0.0.1"})
			return
		}
		var result struct {
			Pass    bool
			Details string
		}
		must(json.NewDecoder(r.Body).Decode(&result))
		if id != 1 {
			fmt.Println("RESULT", toJSON(map[string]any{"name": c.names[id], "pass": result.Pass, "details": result.Details, "ready": c.active == id && c.ready, "import": c.imports}))
			c.stop()
			c.active = 0
			c.ready = false
		} else {
			fmt.Println("LOADER", result.Pass, result.Details)
		}
		reply(true)
	default:
		http.Error(w, "unsupported", 404)
	}
}
func toJSON(v any) string { b, err := json.Marshal(v); must(err); return string(b) }
func main() {
	must(os.Chdir("/tmp"))
	var files map[string][]string
	must(json.NewDecoder(os.Stdin).Decode(&files))
	for _, dir := range []string{"for_spiraltowaspat5", "for_wasp"} {
		must(os.MkdirAll("cases/blockchain_tests/"+dir, 0700))
	}
	for path, keys := range files {
		check(filepath.IsLocal(path) && strings.HasPrefix(path, "blockchain_tests/") && strings.HasSuffix(path, ".json"), "bad fixture path")
		data, err := os.ReadFile("/fixtures/" + path)
		must(err)
		var all map[string]json.RawMessage
		must(json.Unmarshal(data, &all))
		chosen := map[string]json.RawMessage{}
		for _, k := range keys {
			check(all[k] != nil, "unknown selector")
			chosen[k] = all[k]
		}
		dest := "cases/" + path
		must(os.MkdirAll(filepath.Dir(dest), 0700))
		must(os.WriteFile(dest, []byte(toJSON(chosen)), 0600))
	}
	c := &controller{names: map[int]string{}}
	listener, err := net.Listen("tcp", "127.0.0.1:0")
	must(err)
	go http.Serve(listener, c)
	ctx, cancel := context.WithTimeout(context.Background(), 27*time.Minute)
	defer cancel()
	sim := exec.CommandContext(ctx, "/simulator")
	sim.Env = append(os.Environ(), "HIVE_SIMULATOR=http://"+listener.Addr().String(), "TESTPATH=/tmp/cases", "HIVE_TEST_PATTERN=^consensus-wasp$/.*")
	sim.Stdout = os.Stderr
	sim.Stderr = os.Stderr
	must(sim.Run())
}
