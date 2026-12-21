# Compile only. The coordinator restricts p2p to reviewed pipe and loopback tests.
base: base.overrideAttrs (_: {
  buildPhase = ''
    runHook preBuild
    go test -c -buildvcs=false -o "$TMPDIR/peer" ./p2p
    go test -c -buildvcs=false -o "$TMPDIR/msgrate" ./p2p/msgrate
    go test -c -buildvcs=false -o "$TMPDIR/tracker" ./p2p/tracker
    runHook postBuild
  '';
  installPhase = ''
    install -Dm755 -t "$out/bin" "$TMPDIR/peer" "$TMPDIR/msgrate" "$TMPDIR/tracker"
  '';
})
