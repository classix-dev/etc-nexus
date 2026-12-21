# Additional in-memory handler and fetcher tests from the exact client tree.
base: base.overrideAttrs (_: {
  buildPhase = ''
    runHook preBuild
    go test -c -buildvcs=false -o "$TMPDIR/handler" ./eth
    go test -c -buildvcs=false -o "$TMPDIR/fetcher" ./eth/fetcher
    runHook postBuild
  '';
  installPhase = ''
    install -Dm755 -t "$out/bin" "$TMPDIR/handler" "$TMPDIR/fetcher"
  '';
})
