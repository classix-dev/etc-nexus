# Diagnostic only. Disable ECES storage waivers and corrective writes while
# retaining all receipt, root, head and database assertions.
base: base.overrideAttrs (old: {
  postPatch = old.postPatch + ''
    substituteInPlace crates/eces-tests/src/known.rs \
      --replace-fail '.filter(|(address, pre)| {' '.take(0).filter(|(address, pre)| {'
  '';
  buildPhase = old.postBuild;
  postBuild = "";
  installPhase = "install -Dm755 target/x86_64-unknown-linux-gnu/release/nexus-eces $out/bin/retc-strict";
})
