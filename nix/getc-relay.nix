base: (import ./getc-devp2p.nix base).overrideAttrs (old: {
  adapterSource = builtins.readFile ./getc-relay.go;
  buildPhase = ''
    dir=cmd/devp2p/internal/ethtest
    printf '%s' "$adapterSource" > "$dir/nexus_test.go"
    substituteInPlace "$dir/suite_test.go" \
      --replace-fail '_, err = backend.BlockChain().InsertChain(chain.blocks[1:])' '_, err = backend.BlockChain().InsertChain(chain.blocks[1:])
        if err == nil { backend.SetSynced() }'
    go test -c -buildvcs=false -o "$TMPDIR/devp2p" ./cmd/devp2p/internal/ethtest
  '';
})
