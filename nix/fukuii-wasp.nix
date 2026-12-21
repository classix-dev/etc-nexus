{ pkgs, src }:
let
  staged = name: hash: pkgs.requireFile {
    inherit name hash;
    meta.license = []; # Mixed upstream dependencies retain individual notices.
    hashMode = "recursive";
    message = "Stage the reviewed ${name} directory offline.";
  };
in pkgs.stdenvNoCC.mkDerivation {
  pname = "fukuii-wasp";
  version = src.shortRev;
  inherit src;
  jdk = pkgs.jdk25_headless;
  compiler = staged "fukuii-toolchain" "sha256-YvwtS8eR7OqavHuEmjhc3JFOLMhftDpZIZxcZ5rMCk0=";
  libraries = staged "fukuii-libs" "sha256-gKSO2hjabnxcQ1ibBvkR2HYm/6gpNrN8x2sWx+ugt90=";
  doCheck = false;
  dontFixup = true;
  buildPhase = ''
    export HOME=$TMPDIR LANG=C.UTF-8 TZ=UTC
    mkdir classes
    cat >BuildInfo.scala <<'SCALA'
    package com.chipprbots.ethereum.utils
    object BuildInfo {
      val name = "fukuii"
      val version = "0.15.8"
      val scalaVersion = "3.9.0"
      val gitHeadCommit = "${builtins.substring 0 8 src.rev}"
      val gitCurrentBranch = "detached"
      val toMap = Map("name" -> name, "version" -> version, "scalaVersion" -> scalaVersion,
        "gitHeadCommit" -> gitHeadCommit, "gitCurrentBranch" -> gitCurrentBranch)
    }
    SCALA
    find modules/{bytes,crypto,rlp,scalanet,scalanet-discovery}/src/main/scala src/main/scala -type f -name '*.scala' | LC_ALL=C sort >sources
    test "$(wc -l <sources)" -gt 950
    libs=$(printf '%s:' "$libraries"/*.jar)
    "$jdk/bin/java" -Xmx32g -XX:ActiveProcessorCount=24 -XX:+UnlockDiagnosticVMOptions -XX:-ReduceAllocationMerges \
      -cp "$compiler/*" dotty.tools.dotc.Main -classpath "$libs" -encoding utf-8 -source:3.9 \
      -language:adhocExtensions -Xmax-inlines:64 -color:never -d classes BuildInfo.scala @sources
    test -s classes/com/chipprbots/ethereum/App.class
    cp -r src/main/resources/. classes/
    "$jdk/bin/jar" --create --file fukuii.jar --date=2000-01-01T00:00:00Z -C classes .
  '';
  installPhase = ''
    mkdir -p "$out/lib" "$out/bin"
    cp fukuii.jar "$out/lib/"
    cat >"$out/bin/fukuii" <<SCRIPT
    #!${pkgs.bashNonInteractive}/bin/bash
    exec "$jdk/bin/java" -XX:+UnlockDiagnosticVMOptions -XX:-ReduceAllocationMerges -XX:DisableIntrinsic=_base64_decodeBlock --sun-misc-unsafe-memory-access=allow -cp "$out/lib/fukuii.jar:$libraries/*" com.chipprbots.ethereum.App "\$@"
    SCRIPT
    chmod 755 "$out/bin/fukuii"
  '';
}
