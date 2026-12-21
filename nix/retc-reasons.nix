# Diagnostic only. Map two typed EVM errors to their ECES names.
base: base.overrideAttrs (old: {
  postPatch = old.postPatch + ''
    substituteInPlace crates/eces-tests/src/exec.rs \
      --replace-fail 'HandlerError::NonceOverflow => "NONCE_IS_MAX",' \
        'HandlerError::NonceOverflow => "NONCE_IS_MAX",
        HandlerError::PriorityFeeGreaterThanMaxFee => "PRIORITY_GREATER_THAN_MAX_FEE_PER_GAS",
        HandlerError::EmptyAuthorizationList => "TYPE_4_EMPTY_AUTHORIZATION_LIST",'
  '';
  buildPhase = old.postBuild;
  postBuild = "";
  installPhase = "install -Dm755 target/x86_64-unknown-linux-gnu/release/nexus-eces $out/bin/retc-reasons";
})
