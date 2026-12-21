# Reuse the verified Getc vendor tree and compiler. Compile only.
getc: getc.overrideAttrs (_: {
  adapterSource = builtins.readFile ./hive-local.go;
  buildPhase = ''
    runHook preBuild
    printf '%s' "$adapterSource" > "$TMPDIR/controller.go"
    CGO_ENABLED=0 go build -trimpath -buildvcs=false -o "$TMPDIR/hive-local" "$TMPDIR/controller.go"
    for protocol in eth snap; do
      go test -c -buildvcs=false -o "$TMPDIR/$protocol" "./eth/protocols/$protocol"
    done
    runHook postBuild
  '';
  installPhase = ''
    install -Dm755 -t "$out/bin" "$TMPDIR/hive-local" "$TMPDIR/eth" "$TMPDIR/snap"
  '';
})
