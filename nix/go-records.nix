# Only the record, local node database and network utility packages.
base: base.overrideAttrs (_: {
  buildPhase = ''
    runHook preBuild
    mkdir -p "$TMPDIR/records"
    go test -c -buildvcs=false -o "$TMPDIR/records/" ./p2p/enr ./p2p/enode ./p2p/netutil
    runHook postBuild
  '';
  installPhase = ''
    for name in enr enode netutil; do
      install -Dm755 "$TMPDIR/records/$name.test" "$out/bin/$name"
    done
  '';
})
