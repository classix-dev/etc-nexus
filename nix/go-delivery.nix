# In-memory WebTx protocol and transaction delivery tracking.
base: base.overrideAttrs (_: {
  buildPhase = ''
    runHook preBuild
    mkdir -p "$TMPDIR/delivery"
    go test -c -buildvcs=false -o "$TMPDIR/delivery/" ./eth/protocols/webtx ./eth/txtracker
    runHook postBuild
  '';
  installPhase = ''
    for name in webtx txtracker; do
      install -Dm755 "$TMPDIR/delivery/$name.test" "$out/bin/$name"
    done
  '';
})
