# Local admission, ordering, journaling and pool behavior.
base: base.overrideAttrs (_: {
  buildPhase = ''
    runHook preBuild
    mkdir -p "$TMPDIR/admission"
    go test -c -buildvcs=false -o "$TMPDIR/admission/" ./core/txpool ./core/txpool/legacypool ./core/txpool/txorder ./core/txpool/locals
    runHook postBuild
  '';
  installPhase = ''
    for name in txpool legacypool txorder locals; do
      install -Dm755 "$TMPDIR/admission/$name.test" "$out/bin/$name"
    done
  '';
})
