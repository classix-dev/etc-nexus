# Compile the pinned client's own loopback protocol suites and preserve their testdata.
getc: getc.overrideAttrs (_: {
  buildPhase = ''
    go test -c -buildvcs=false -o "$TMPDIR/devp2p" ./cmd/devp2p/internal/ethtest
  '';
  installPhase = ''
    install -Dm755 "$TMPDIR/devp2p" "$out/bin/devp2p"
    cp -r cmd/devp2p/internal/ethtest/testdata "$out/testdata"
  '';
})
