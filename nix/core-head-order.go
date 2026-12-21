package downloader

import (
    "flag"
    "fmt"
    "math/big"
    "os"
    "testing"
    "github.com/ethereum/go-ethereum/common"
    "github.com/ethereum/go-ethereum/core/types"
)

func TestMain(m *testing.M) {
    flag.Parse()
    if err := flag.Set("test.run", "^TestNexusOrder$"); err != nil { panic(err) }
    os.Exit(m.Run())
}

// Deliver all six headers, then import a chosen prefix before the end signal.
func TestNexusOrder(t *testing.T) {
    for n := 0; n <= 6; n++ {
        t.Run(fmt.Sprint(n), func(t *testing.T) {
            t.Parallel()
            tester := newTester(t)
            defer tester.terminate()
            d := tester.downloader
            blocks := testChainBase.blocks[1:7]
            d.mode.Store(uint32(SnapSync))
            d.queue.Prepare(1, SnapSync)
            d.cancelCh = make(chan struct{})
            task := &headerTask{headers: make([]*types.Header,6), hashes: make([]common.Hash,6)}
            d.td = new(big.Int).Set(testChainBase.blocks[0].Difficulty())
            for i,b := range blocks {
                task.headers[i], task.hashes[i] = b.Header(), b.Hash()
                d.td.Add(d.td,b.Difficulty())
            }
            done := make(chan error,1)
            go func(){ done <- d.processHeaders(1,d.td,nil,false) }()
            d.headerProcCh <- task
            for _, ch := range []chan bool{d.queue.blockWakeCh,d.queue.receiptWakeCh} {
                select {
                case <-ch:
                case err := <-done: t.Fatal(err)
                }
            }
            head := func() uint64 {return tester.chain.CurrentHeader().Number.Uint64()}
            if head()!=6 { t.Fatal(head()) }
            if n>0 {
                if _,err:=tester.chain.InsertChain(blocks[:n]); err!=nil {t.Fatal(err)}
            }
            before := head()
            d.headerProcCh <- nil
            <-d.totalDiffCh
            err := <-done
            t.Logf("ORDER prefix=%d before=%d after=%d err=%v",n,before,head(),err)
            if n==0 || n==6 {
                if err!=nil || before!=6 || head()!=6 {t.Fatal("control")}
            } else if err!=errStallingPeer || before!=uint64(n) || head()!=0 {t.Fatal("partial import")}
        })
    }
}
