# Peer compatibility checks using the client's own fork schedule and test vectors.
base: base.overrideAttrs (_: {
  buildPhase = ''
    runHook preBuild
    go test -c -buildvcs=false -o "$TMPDIR/forkid" ./core/forkid
    runHook postBuild
  '';
  installPhase = "install -Dm755 $TMPDIR/forkid $out/bin/forkid";
})
