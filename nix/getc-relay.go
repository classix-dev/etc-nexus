package ethtest

import (
	"errors"
	"flag"
	"os"
	"testing"
	"time"

	"github.com/ethereum/go-ethereum/common"
	"github.com/ethereum/go-ethereum/core/types"
	"github.com/ethereum/go-ethereum/eth/protocols/eth"
	"github.com/ethereum/go-ethereum/rlp"
)

func TestNexusRelay(t *testing.T) {
	jwtPath, _, err := makeJWTSecret(t)
	if err != nil { t.Fatal(err) }
	node, err := runGeth("./testdata", jwtPath, eth.ETH68)
	if err != nil { t.Fatal(err) }
	defer node.Close()
	s, err := NewSuite(node.Server().Self(), "./testdata", "", "")
	if err != nil { t.Fatal(err) }
	connect := func() *Conn {
		c, err := s.dial()
		if err != nil { t.Fatal(err) }
		t.Cleanup(func(){ c.Close() })
		if err := c.peer(s.chain, nil); err != nil { t.Fatal(err) }
		if c.negotiatedProtoVersion != 68 { t.Fatal(c.negotiatedProtoVersion) }
		return c
	}
	send, recv := connect(), connect()
	sign := func(index int, gas uint64, spendBalance bool) *types.Transaction {
		from, nonce := s.chain.GetSender(index)
		tx := &types.LegacyTx{Nonce: nonce, GasPrice: common.Big1, To: &common.Address{0xaa}, Gas: gas}
		if spendBalance {
			tx.Value = s.chain.Balance(from)
			if tx.Value.Sign() <= 0 { t.Fatal("unfunded sender") }
		}
		signed, err := s.chain.SignTx(from, types.NewTx(tx))
		if err != nil { t.Fatal(err) }
		return signed
	}
	lowGas := sign(0, 20999, false)
	overBudget := sign(1, 30000, true)
	valid := sign(2, 30000, false)
	raw, err := rlp.EncodeToRawList([]*types.Transaction{lowGas, overBudget, valid})
	if err != nil { t.Fatal(err) }
	if err := send.Write(ethProto, eth.TransactionsMsg, eth.TransactionsPacket{RawList: raw}); err != nil { t.Fatal(err) }
	seen := false
	check := func(hash common.Hash) {
		switch hash {
		case lowGas.Hash(): t.Fatal("underfunded gas limit relayed")
		case overBudget.Hash(): t.Fatal("unaffordable transaction relayed")
		case valid.Hash(): seen = true
		}
	}
	for {
		msg, err := recv.ReadEth()
		if errors.Is(err, os.ErrDeadlineExceeded) && seen { break }
		if err != nil { t.Fatal(err) }
		switch p := msg.(type) {
		case *eth.TransactionsPacket:
			items, err := p.Items()
			if err != nil { t.Fatal(err) }
			for _, tx := range items { check(tx.Hash()) }
		case *eth.NewPooledTransactionHashesPacket72:
			for _, h := range p.Hashes { check(h) }
		default: t.Fatalf("unexpected %T", msg)
		}
	}
	if timeout != 2*time.Second { t.Fatal(timeout) }
	t.Log("ETH68 valid relayed, low gas and insufficient balance absent for 2s")
}

func TestMain(m *testing.M) {
	flag.Parse()
	if err := flag.Set("test.run", "^TestNexusRelay$"); err != nil { panic(err) }
	os.Exit(m.Run())
}
