base: base.overrideAttrs (old: {
  postPatch = old.postPatch + ''
    testfile=crates/etc-node/tests/e2e/pow.rs
    substituteInPlace "$testfile" \
      --replace-fail 'config.debug.invalid_block_hook = None;' '
        config.debug.invalid_block_hook = None;
        config.network.port = if std::env::var("ROLE").unwrap() == "seed" { 30311 } else { 30312 };
        config.network.addr = "127.0.0.1".parse().unwrap();
        config.network.bootnodes = Some(Vec::new());
        config.network.nat = "none".parse().unwrap();
        config.network.discovery.disable_discovery = true;
        config.network.discovery.disable_dns_discovery = true;
        config.network.discovery.disable_nat = true;
      '
    cat >> "$testfile" <<'EOF'
    ${builtins.readFile ./retc-partner.rs}
    EOF
  '';
  buildPhase = ''
    cargo test --locked --offline --target x86_64-unknown-linux-gnu --release \
      -j "$NIX_BUILD_CORES" --no-run -p etc-node --test e2e
  '';
  postBuild = "";
  installPhase = ''
    set -- target/x86_64-unknown-linux-gnu/release/deps/e2e-????????????????
    test "$#" -eq 1
    install -Dm755 "$1" "$out/bin/retc-partner"
  '';
})
