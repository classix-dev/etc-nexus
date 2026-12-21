# Apply the feature-gated test patch inside the qualified, fully offline graph.
# Extra direct Cargo edges point at existing dependencies in the same lock.
retcWasp: retcWasp.overrideAttrs (_: {
  # The cargo setup hook first verifies the original vendor lock. Verify both
  # sides of this local dependency-edge change before invoking Cargo.
  buildPhase = ''
    echo '69bc3b71852302ff2a97a2dea9a9cdc0701aac1db3fd2aebd526579f73990f7e  Cargo.lock' | sha256sum -c -
    patch --batch --fuzz=0 -p1 <<'PATCH'
    ${builtins.readFile ./retc-historical.patch}
    PATCH
    echo '593225b3f65a35009676ce41ed0a1868cdf339776ef10b52094d89cb83331203  Cargo.lock' | sha256sum -c -
    cat > crates/eces-tests/src/bin/retc-historical.rs <<'RS'
    ${builtins.readFile ./retc-historical.rs}
    RS
    cargo build --locked --offline --target x86_64-unknown-linux-gnu --release \
      -j "$NIX_BUILD_CORES" -p eces-tests --features historical-tests --bin retc-historical
    # Compile only. The guarded pilot executes the test binary in the qualified image.
    cargo test --locked --offline --target x86_64-unknown-linux-gnu --release --no-run \
      -j "$NIX_BUILD_CORES" -p eces-tests --features historical-tests --lib
  '';
  postBuild = "";
  installPhase = ''
    dir=target/x86_64-unknown-linux-gnu/release
    install -Dm755 "$dir/retc-historical" "$out/bin/retc-historical"
    testbin=$(find "$dir/deps" -maxdepth 1 -type f -name 'eces_tests-*' -executable)
    install -Dm755 "$testbin" "$out/bin/retc-historical-tests"
  '';
})
