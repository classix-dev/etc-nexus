# Exercise the existing SNAP/2 suite and PoW-compatible ETH/68 transaction paths.
base: (import ./getc-devp2p.nix base).overrideAttrs (old: {
  buildPhase = ''
    dir=cmd/devp2p/internal/ethtest
    # The test reader uses the SNAP/1 length even after negotiating SNAP/2.
    substituteInPlace "$dir/conn.go" --replace-fail 'if getProto(code) != snapProto {' 'if !(c.negotiatedSnapProtoVersion == 2 && code >= baseProtoLen+ethProtoLen+snapProtoLen && code < baseProtoLen+ethProtoLen+10) && getProto(code) != snapProto {'
    substituteInPlace "$dir/suite_test.go" \
      --replace-fail 'suite.SnapTests()' 'suite.Snap2Tests()' \
      --replace-fail 'for _, test := range suite.EthTests() {' 'for _, test := range suite.EthTests() {
        if test.Name != "Transaction" && test.Name != "NewPooledTxs" && test.Name != "LargeTxRequest" { continue }' \
      --replace-fail '_, err = backend.BlockChain().InsertChain(chain.blocks[1:])' '_, err = backend.BlockChain().InsertChain(chain.blocks[1:])
        if err == nil { backend.SetSynced() }'
    sed -i '/if reason, ok := powInapplicable/,/^\s*}/d' "$dir/suite_test.go"
    sed -i -E '/^func .* Test(Transaction|LargeTxRequest|NewPooledTxs)\(/,/^}/ {
      /if err := s.engine.sendForkchoiceUpdated/,/^\s*}/d
      s/types.DynamicFeeTx/types.LegacyTx/
      /ChainID:|GasTipCap:/d
      s/GasFeeCap: s.chain.Head\(\).BaseFee\(\)/GasPrice: common.Big1/
      /for _, got := range responseTxs/i if len(responseTxs) != count { t.Fatalf("only %d transactions returned",len(responseTxs)) }
      /unexpected tx received:/,+1 { /^\s*}/a delete(set, got.Hash())
      }
    }' "$dir/suite.go"
  '' + old.buildPhase;
})
