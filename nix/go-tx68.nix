# Run the three upstream transaction handler checks with Getc's PoW test
# constructor and ETH/68 handshake. Only the test file changes.
base: base.overrideAttrs (_: {
  buildPhase = ''
    runHook preBuild
    # The PoW test constructor sets BlobPool on the handler but omits
    # the wrapper field. Both pools use the same testTxPool.
    substituteInPlace eth/handler_eth_test.go \
      --replace-fail '"github.com/ethereum/go-ethereum/core"' '"github.com/ethereum/go-ethereum/core"
    "github.com/ethereum/go-ethereum/core/forkid"' \
      --replace-fail 'TestRecvTransactions69(t *testing.T) { testRecvTransactions(t, eth.ETH69)' 'TestRecvTransactions68(t *testing.T) { testRecvTransactions(t, eth.ETH68)' \
      --replace-fail 'TestSendTransactions69(t *testing.T) { testSendTransactions(t, eth.ETH69)' 'TestSendTransactions68(t *testing.T) { testSendTransactions(t, eth.ETH68)' \
      --replace-fail 'TestTransactionPropagation69(t *testing.T) { testTransactionPropagation(t, eth.ETH69)' 'TestTransactionPropagation68(t *testing.T) { testTransactionPropagation(t, eth.ETH68)' \
      --replace-fail 'newTestHandler(ethconfig.FullSync)' 'newTestHandlerPoWWithBlocks(0)' \
      --replace-fail 'handler.txpool, handler.blobpool, nil' 'handler.txpool, handler.txpool, nil' \
      --replace-fail 'head := handler.chain.CurrentBlock()' 'head := handler.chain.Genesis()' \
      --replace-fail '.Handshake(1, handler.chain, eth.BlockRangeUpdatePacket{EarliestBlock: 0, LatestBlock: head.Number.Uint64(), LatestBlockHash: head.Hash()})' '.Handshake68PoW(1, handler.chain.GetTd(head.Hash(), 0), head.Hash(), head.Hash(), forkid.NewIDWithChain(handler.chain), forkid.NewFilter(handler.chain))'
    go test -c -buildvcs=false -o "$TMPDIR/tx68" ./eth
    runHook postBuild
  '';
  installPhase = "install -Dm755 $TMPDIR/tx68 $out/bin/tx68";
})
