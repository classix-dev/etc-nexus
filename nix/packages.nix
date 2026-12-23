{ pkgs, inputs }:
let
  # Pin the Git dependencies of each Retc Cargo.lock. The upstream recipe
  # otherwise calls builtins.fetchGit during evaluation.
  retc = { src, rustPlatform ? pkgs.rustPlatform, outputHashes }: pkgs.callPackage (inputs.etc-nix + "/pkgs/retc.nix") {
    inherit (src) rev;
    version = "unstable-${src.shortRev}";
    srcOverride = src;
    rustPlatform = rustPlatform // {
      buildRustPackage = args: rustPlatform.buildRustPackage (args // {
        cargoLock = {
          inherit (args.cargoLock) lockFile;
          inherit outputHashes;
        };
      });
    };
  };
  # Retc on Reth 2.12 asks for Rust 1.100, newer than the pinned nixpkgs has.
  # The toolchain comes from the rust-overlay that etc-nix pins.
  rust = (pkgs.extend inputs.etc-nix.inputs.rust-overlay.overlays.default).rust-bin.stable."1.100.1".minimal;

  # Compile the node and native test binary together. Never run either here.
  goClient = name: src: vendorHash: pkgs.buildGoModule {
    pname = "${name}-wasp";
    version = src.shortRev;
    inherit src vendorHash;
    doCheck = false;
    env.CGO_ENABLED = "1";
    # go mod vendor skips native files outside the imported Go packages.
    modPostBuild = if name == "getc" then ''
      binding=github.com/pk910/hashtree-bindings
      archive=lib/linux_amd64/libhashtree.a
      install -Dm644 "$GOPATH/pkg/mod/$binding@v0.2.6/$archive" "vendor/$binding/$archive"
    '' else ''
      binding=github.com/ethereum/evmc/v7
      for file in include/evmc/{evmc,helpers,loader}.h lib/loader/loader.c; do
        install -Dm644 "$GOPATH/pkg/mod/$binding@v7.5.0/$file" "vendor/$binding/$file"
      done
    '';
    buildPhase = ''
      runHook preBuild
      go build -buildvcs=false -o "$TMPDIR/${name}" ./cmd/geth
      go test -c -buildvcs=false -o "$TMPDIR/fixtures" ./tests
      runHook postBuild
    '';
    installPhase = ''
      install -Dm755 "$TMPDIR/${name}" "$out/bin/${name}"
      install -Dm755 "$TMPDIR/fixtures" "$out/bin/fixtures"
    '';
  };

  hive = pname: modRoot: vendorHash: pkgs.buildGoModule {
    inherit pname modRoot vendorHash;
    version = inputs.hive.shortRev;
    src = inputs.hive;
    patches = [ ./hive-wasp.patch ];
    env.CGO_ENABLED = "0";
    doCheck = false;
    buildPhase = ''
      go build -buildvcs=false -o "$TMPDIR/${pname}" .
    '';
    installPhase = ''
      install -Dm755 "$TMPDIR/${pname}" "$out/bin/${pname}"
    '';
  };
  coreWasp = goClient "core-geth" inputs.core-geth-wasp
    "sha256-o9MFyNYrd5Pms4IaCpRnQXipCP14mrhpJDinmdemZUY=";
  getcWasp = goClient "getc" inputs.getc-wasp
    "sha256-CovK1Nosr7GwW7EaWoPcipdSz9tOZy4d8eO+Cku5ikU=";
  retcWasp = (retc {
    src = inputs.retc-wasp;
    rustPlatform = pkgs.makeRustPlatform { cargo = rust; rustc = rust; };
    outputHashes."ef-tests-2.12.1" = "sha256-E2vMZLLhAvaX0955AIljNl5hrPt1ixwhxlVa1nxp8ac=";
  }).overrideAttrs (old: {
    buildInputs = (old.buildInputs or []) ++ [ pkgs.zstd ];
    # The pinned crates supply AWS-LC and the prefixed jemalloc used by RetC.
    dontCargoUseSystemLibs = true;
    ZSTD_SYS_USE_PKG_CONFIG = "1";
    postPatch = ''
      mkdir -p crates/eces-tests/src/bin
      cp ${./retc-eces.rs} crates/eces-tests/src/bin/nexus-eces.rs
    '';
    # Build the regular node first, before enabling any test-only features.
    postBuild = ''
      cargo build --locked --offline --target x86_64-unknown-linux-gnu --release \
        -j "$NIX_BUILD_CORES" -p eces-tests --features eces-tests --bin nexus-eces
    '';
    installPhase = ''
      runHook preInstall
      install -Dm755 target/x86_64-unknown-linux-gnu/release/retc "$out/bin/retc"
      install -Dm755 target/x86_64-unknown-linux-gnu/release/nexus-eces "$out/bin/nexus-eces"
      runHook postInstall
    '';
    CARGO_PROFILE_RELEASE_LTO = "off";
    CARGO_PROFILE_RELEASE_INCREMENTAL = "false";
    VERGEN_BUILD_TIMESTAMP = "1970-01-01T00:00:01.000000000Z";
  });
  genesisProbe = base: executable: pow: base.overrideAttrs (_: {
    peerSource = builtins.replaceStrings
      [ "--fakepow" "GETC" "--maxpeers=2" ]
      [ pow executable "--maxpeers=0" ]
      (builtins.head (builtins.split "func main" (builtins.readFile ./peer-local.go)))
      + builtins.readFile ./genesis.go.inc;
    buildPhase = getc-peer.buildPhase;
    installPhase = getc-peer.installPhase;
  });
  getc-peer = getcWasp.overrideAttrs (_: {
    peerSource = builtins.readFile ./peer-local.go;
    buildPhase = ''
      printf '%s' "$peerSource" > "$TMPDIR/peer.go"
      CGO_ENABLED=0 go build -trimpath -buildvcs=false -o "$TMPDIR/peer" "$TMPDIR/peer.go"
    '';
    installPhase = "install -Dm755 $TMPDIR/peer $out/bin/peer";
  });
in {
  fukuii = pkgs.fukuii-bin.override {
    version = "0.15.8";
    hash = "sha256-nRogGEhYrtT93+kIhcs8Nu8MDHeOWvEmy8txcC6Csec=";
  };
  core-geth = pkgs.core-geth-bin.override {
    version = "1.12.23";
    hash = "sha256-osw+2zuSxt736J1zLBNrinWf8BEm27b2DLnhEyJk5KA=";
  };
  getc = pkgs.getc-bin.override {
    version = "1.17.11-etc.2";
    gitCommit = "c41431b1";
    hash = "sha256-09dpgywt66OdELUOp5xrcvAQHbqtVhcnPtS8Dy2ojC0=";
  };
  betc = pkgs.besu-etc-bin;
  netc = pkgs.nethermind-etc-bin.override {
    version = "2.3.0.2";
    hash = "sha256-cX8XcxXyZ9KvlwvQ13xOLPz1bKCvsOkQ85xm56F6ENs=";
  };
  retc = retc {
    src = inputs.retc;
    outputHashes = {
      "ef-tests-2.11.0" = "sha256-HA041qzWEN+KfsAyc2vcpcuV5aVWBKoCqMfg9FjtKGk=";
      "reth-codecs-0.8.2" = "sha256-xUGM6YD5A8aWrTD0+hATmL4aeMJ4nQGuS/FLbucTV2U=";
      "evm2-0.1.0" = "sha256-T848lt3vrDVWq8JoMtv2JMkIyryB18+0r0cEC2KSDAQ=";
    };
  };

  netc-eces = import ./netc-eces.nix { inherit pkgs; src = inputs.netc-wasp; };
  netc-wasp = import ./netc-wasp.nix { inherit pkgs; src = inputs.netc-wasp; };
  getc-genesis = genesisProbe getcWasp "GETC" "--fakepow";
  core-geth-genesis = genesisProbe coreWasp "CORE_GETH" "--fakepow.poisson";
  core-geth-wasp = coreWasp;
  core-geth-peer-state = coreWasp.overrideAttrs (_: {
    peerSource = builtins.replaceStrings
      [ "--fakepow" "GETC" "--verbosity=3" ]
      [ "--fakepow.poisson" "CORE_GETH" "--verbosity=4" ]
      (builtins.head (builtins.split "func main" (builtins.readFile ./peer-local.go)))
      + builtins.readFile ./peer-state.go.inc;
    buildPhase = getc-peer.buildPhase;
    installPhase = getc-peer.installPhase;
  });
  core-geth-wire = coreWasp.overrideAttrs (_: {
    adapterSource = builtins.readFile ./core-peer.go;
    buildPhase = ''
      printf '%s' "$adapterSource" > "$TMPDIR/peer.go"
      go build -trimpath -buildvcs=false -o "$TMPDIR/peer" "$TMPDIR/peer.go"
      go test -c -buildvcs=false -o "$TMPDIR/devp2p" ./cmd/devp2p/internal/ethtest
    '';
    installPhase = ''
      install -Dm755 -t "$out/bin" "$TMPDIR/peer" "$TMPDIR/devp2p"
      cp -r cmd/devp2p/internal/ethtest/testdata "$out/testdata"
    '';
  });
  core-geth-cross = coreWasp.overrideAttrs (_: {
    adapterSource = builtins.readFile ./cross-peer.go;
    buildPhase = ''
      printf '%s' "$adapterSource" > "$TMPDIR/peer.go"
      go build -trimpath -buildvcs=false -o "$TMPDIR/peer" "$TMPDIR/peer.go"
    '';
    installPhase = ''
      install -Dm755 -t "$out/bin" "$TMPDIR/peer"
    '';
  });
  core-geth-partner = coreWasp.overrideAttrs (_: {
    adapterSource = (builtins.head (builtins.split "source := os.Getenv" (builtins.readFile ./cross-peer.go)))
      + (builtins.readFile ./partner.go.inc);
    buildPhase = ''
      printf '%s' "$adapterSource" > "$TMPDIR/peer.go"
      go build -trimpath -buildvcs=false -o "$TMPDIR/peer" "$TMPDIR/peer.go"
    '';
    installPhase = ''
      install -Dm755 -t "$out/bin" "$TMPDIR/peer"
    '';
  });
  core-geth-order = coreWasp.overrideAttrs (_: {
    adapterSource = builtins.readFile ./core-head-order.go;
    buildPhase = ''
      printf '%s' "$adapterSource" > eth/downloader/nexus_order_test.go
      go test -c -buildvcs=false -o "$TMPDIR/order" ./eth/downloader
    '';
    installPhase = "install -Dm755 $TMPDIR/order $out/bin/order";
  });
  core-geth-integration = coreWasp.overrideAttrs (_: {
    adapterSource = builtins.readFile ./core-hive.go;
    buildPhase = ''
      printf '%s' "$adapterSource" > "$TMPDIR/controller.go"
      go build -trimpath -buildvcs=false -o "$TMPDIR/hive-local" "$TMPDIR/controller.go"
      for protocol in eth snap; do
        go test -c -buildvcs=false -o "$TMPDIR/$protocol" "./eth/protocols/$protocol"
      done
      go test -c -buildvcs=false -o "$TMPDIR/downloader" ./eth/downloader
    '';
    installPhase = ''
      install -Dm755 -t "$out/bin" "$TMPDIR/hive-local" "$TMPDIR/eth" "$TMPDIR/snap" "$TMPDIR/downloader"
    '';
  });
  getc-wasp = getcWasp;
  getc-records = import ./go-records.nix getcWasp;
  core-geth-records = import ./go-records.nix coreWasp;
  getc-peers = import ./go-peers.nix getcWasp;
  core-geth-peers = import ./go-peers.nix coreWasp;
  getc-tx68 = import ./go-tx68.nix getcWasp;
  getc-delivery = import ./go-delivery.nix getcWasp;
  getc-admission = import ./go-admission.nix getcWasp;
  getc-receipt-size = (import ./getc-devp2p.nix getcWasp).overrideAttrs (old: {
    measure = builtins.readFile ./receipt-size.go.inc;
    buildPhase = ''
      dir=cmd/devp2p/internal/ethtest
      sed -i 's/^func Test/func originalTest/' "$dir/"*_test.go
      substituteInPlace "$dir/suite_test.go" --replace-fail '_, err = backend.BlockChain().InsertChain' 'measuredChain = backend.BlockChain()
        _, err = backend.BlockChain().InsertChain'
      printf '%s' "$measure" > "$dir/receipt_size_test.go"
    '' + old.buildPhase;
  });
  getc-devp2p-extra = import ./getc-devp2p-extra.nix getcWasp;
  getc-relay = import ./getc-relay.nix getcWasp;
  getc-forkid = import ./go-forkid.nix getcWasp;
  core-geth-forkid = import ./go-forkid.nix coreWasp;
  getc-network = import ./go-network.nix getcWasp;
  core-geth-network = import ./go-network.nix coreWasp;
  getc-integration = import ./getc-integration.nix getcWasp;
  getc-snap-state = getcWasp.overrideAttrs (_: {
    adapterSource = builtins.readFile ./getc-snap-state.go;
    buildPhase = ''
      printf '%s' "$adapterSource" > core/nexus_state_test.go
      go test -c -buildvcs=false -o "$TMPDIR/state-check" ./core
    '';
    installPhase = "install -Dm755 $TMPDIR/state-check $out/bin/state-check";
  });
  getc-downloader = getcWasp.overrideAttrs (_: {
    buildPhase = ''
      go test -c -buildvcs=false -o "$TMPDIR/downloader" ./eth/downloader
    '';
    installPhase = "install -Dm755 $TMPDIR/downloader $out/bin/downloader";
  });
  retc-controller = coreWasp.overrideAttrs (_: {
    peerSource = builtins.readFile ./retc-controller.go;
    buildPhase = ''
      printf '%s' "$peerSource" > "$TMPDIR/controller.go"
      CGO_ENABLED=0 go build -trimpath -buildvcs=false -o "$TMPDIR/controller" "$TMPDIR/controller.go"
    '';
    installPhase = "install -Dm755 $TMPDIR/controller $out/bin/controller";
  });
  getc-peer-choice = getc-peer.overrideAttrs (old: {
    peerSource = builtins.replaceStrings
      [ "run := func(extra" "func main() {" "Genesis    map[string]any" "data, err := json.Marshal(fixture.Genesis)" ]
      [ ((builtins.readFile ./getc-snap-choice.inc) + "run := func(extra")
        "var scheme string\nfunc main() {"
        "Scheme string\nGenesis    map[string]any"
        "scheme = fixture.Scheme; check(scheme == \"hash\" || scheme == \"path\", \"scheme\"); data, err := json.Marshal(fixture.Genesis)" ]
      old.peerSource;
  });
  getc-peer-hash = getcWasp.overrideAttrs (_: {
    peerSource = builtins.replaceStrings [ "run := func(extra" ] [
      "if mode == \"snap\" { args = append(args, \"--state.scheme=hash\") }; run := func(extra"
    ] (builtins.readFile ./peer-local.go);
    buildPhase = ''
      printf '%s' "$peerSource" > "$TMPDIR/peer.go"
      CGO_ENABLED=0 go build -trimpath -buildvcs=false -o "$TMPDIR/peer" "$TMPDIR/peer.go"
    '';
    installPhase = "install -Dm755 $TMPDIR/peer $out/bin/peer";
  });
  inherit getc-peer;
  getc-storage-observe = getcWasp.overrideAttrs (_: {
    observer = builtins.readFile ./storage-observe.go.inc;
    buildPhase = ''
      printf '%s' "$observer" > tests/nexus_observe_test.go
      go test -c -buildvcs=false -o "$TMPDIR/observe" ./tests
    '';
    installPhase = "install -Dm755 $TMPDIR/observe $out/bin/observe";
  });
  getc-block-both = getcWasp.overrideAttrs (_: {
    observer = builtins.replaceStrings
      [ "type nexusInput = BlockTest" "input.json" "result, err := core.NewStateProcessor" "len(inputs) != 32" ]
      [ "type nexusInput struct { Case BlockTest; Clear []common.Address }" "input.Case.json"
        ((builtins.readFile ./block-both.go.inc) + "result, err := core.NewStateProcessor")
        "len(inputs) != 3" ]
      (builtins.readFile ./block-observe.go.inc);
    buildPhase = ''
      printf '%s' "$observer" > tests/nexus_observe_test.go
      go test -c -buildvcs=false -o "$TMPDIR/observe" ./tests
    '';
    installPhase = "install -Dm755 $TMPDIR/observe $out/bin/observe";
  });
  # Disposable modified test binary only. No replacement client or OCI layer.
  core-geth-legacy = coreWasp.overrideAttrs (_: {
    adapterSource = builtins.readFile ./core-legacy.go;
    buildPhase = ''
      printf '%s' "$adapterSource" > tests/nexus_legacy_test.go
      go test -c -buildvcs=false -o "$TMPDIR/legacy" ./tests
    '';
    installPhase = "install -Dm755 $TMPDIR/legacy $out/bin/legacy";
  });
  getc-legacy = getcWasp.overrideAttrs (_: {
    adapterSource = builtins.readFile ./getc-legacy.go;
    buildPhase = ''
      printf '%s' "$adapterSource" > tests/nexus_legacy_test.go
      go test -c -buildvcs=false -o "$TMPDIR/legacy" ./tests
    '';
    installPhase = "install -Dm755 $TMPDIR/legacy $out/bin/legacy";
  });
  getc-pivot = getcWasp.overrideAttrs (_: {
    adapterSource = builtins.readFile ./getc-pivot.go;
    buildPhase = ''
      dir=eth/downloader
      printf '%s' "$adapterSource" > "$dir/nexus_pivot_test.go"
      substituteInPlace "$dir/downloader_test.go" --replace-fail \
        'core.NewBlockChain(db, gspec, engine, nil)' \
        'core.NewBlockChain(db, gspec, engine, core.DefaultConfig().WithStateScheme(rawdb.PathScheme))'
      substituteInPlace "$dir/downloader.go" --replace-fail 'type Downloader struct {' 'type Downloader struct {
        nexusDelayed bool'
      substituteInPlace "$dir/downloader_pow.go" --replace-fail \
        'if d.blockchain.TrieDB().Scheme() == rawdb.PathScheme {' \
        'if !d.nexusDelayed && d.blockchain.TrieDB().Scheme() == rawdb.PathScheme {' \
        --replace-fail 'rawdb.WriteLastPivotNumber(d.stateDB, pivotNumber)' \
        'if d.nexusDelayed && d.blockchain.TrieDB().Scheme() == rawdb.PathScheme {
          if err := d.blockchain.TrieDB().Disable(); err != nil { return err }
        }
        rawdb.WriteLastPivotNumber(d.stateDB, pivotNumber)'
      go test -c -buildvcs=false -o "$TMPDIR/pivot" ./eth/downloader
    '';
    installPhase = "install -Dm755 $TMPDIR/pivot $out/bin/pivot";
  });
  getc-frame = getcWasp.overrideAttrs (_: {
    frame = builtins.readFile ./getc-frame.go.inc;
    blocks = builtins.readFile ./block-observe.go.inc;
    states = builtins.replaceStrings
      [ "nexusInput" "nexusObservation" "observeState" "TestNexusObserve" ]
      [ "frameInput" "frameObservation" "observeFrameState" "TestNexusStates" ]
      (builtins.readFile ./storage-observe.go.inc);
    buildPhase = ''
      printf '%s' "$frame" > core/state/nexus_frame.go
      substituteInPlace core/state/statedb.go --replace-fail \
        'func (s *StateDB) CreateContract(addr common.Address) {' \
        'func (s *StateDB) CreateContract(addr common.Address) {
          s.nexusReset(addr)'
      printf '%s' "$blocks" > tests/nexus_blocks_test.go
      printf '%s' "$states" > tests/nexus_states_test.go
      go test -c -buildvcs=false -o "$TMPDIR/observe" ./tests
    '';
    installPhase = "install -Dm755 $TMPDIR/observe $out/bin/observe";
  });
  getc-block-clear = getcWasp.overrideAttrs (_: {
    observer = builtins.replaceStrings
      [ "type nexusInput = BlockTest" "input.json" "result, err := core.NewStateProcessor" "len(inputs) != 32" ]
      [ "type nexusInput struct { Case BlockTest; Clear *common.Address }" "input.Case.json"
        ((builtins.readFile ./block-clear.go.inc) + "result, err := core.NewStateProcessor")
        "len(inputs) != 74" ]
      (builtins.readFile ./block-observe.go.inc);
    buildPhase = ''
      printf '%s' "$observer" > tests/nexus_observe_test.go
      go test -c -buildvcs=false -o "$TMPDIR/observe" ./tests
    '';
    installPhase = "install -Dm755 $TMPDIR/observe $out/bin/observe";
  });
  getc-block-observe = getcWasp.overrideAttrs (_: {
    observer = builtins.readFile ./block-observe.go.inc;
    buildPhase = ''
      printf '%s' "$observer" > tests/nexus_observe_test.go
      go test -c -buildvcs=false -o "$TMPDIR/observe" ./tests
    '';
    installPhase = "install -Dm755 $TMPDIR/observe $out/bin/observe";
  });
  getc-storage-roots = getc-peer.overrideAttrs (_: {
    peerSource = builtins.readFile ./storage-roots.go;
    installPhase = "install -Dm755 $TMPDIR/peer $out/bin/roots";
  });
  getc-peer-state = getc-peer.overrideAttrs (_: {
    peerSource = builtins.head (builtins.split "func main" (builtins.readFile ./peer-local.go))
      + builtins.readFile ./peer-state.go.inc;
  });
  getc-peer-prefix = getc-peer.overrideAttrs (_: {
    peerSource = builtins.replaceStrings [ "--verbosity=3" ] [ "--verbosity=5" ]
      (builtins.head (builtins.split "func main" (builtins.readFile ./peer-local.go)))
      + builtins.replaceStrings [ "Chain, Root string" "var info struct" "i < 450" ]
        [ "Chain, Root, Prefix, PrefixRoot string\n Height int"
          ((builtins.readFile ./peer-prefix.go.inc) + "var info struct") "i < 210" ]
        (builtins.readFile ./peer-state.go.inc);
  });
  core-geth-peer-prefix = coreWasp.overrideAttrs (_: {
    peerSource = builtins.replaceStrings [ "--verbosity=3" "--fakepow" "GETC" ] [ "--verbosity=5" "--fakepow.poisson" "CORE_GETH" ]
      (builtins.head (builtins.split "func main" (builtins.readFile ./peer-local.go)))
      + builtins.replaceStrings [ "Chain, Root string" "var info struct" "i < 450" ]
        [ "Chain, Root, Prefix, PrefixRoot string\n Height int"
          ((builtins.readFile ./peer-prefix.go.inc) + "var info struct") "i < 210" ]
        (builtins.readFile ./peer-state.go.inc);
    buildPhase = getc-peer.buildPhase;
    installPhase = getc-peer.installPhase;
  });
  getc-peer-state-trace = getc-peer.overrideAttrs (_: {
    peerSource = builtins.replaceStrings [ "--verbosity=3" ] [ "--verbosity=5" ]
      (builtins.head (builtins.split "func main" (builtins.readFile ./peer-local.go)))
      + builtins.readFile ./peer-state.go.inc;
  });
  getc-peer-recovery = getc-peer.overrideAttrs (_: {
    peerSource = builtins.replaceStrings
      [ "func start(dir" "must(os.Mkdir(dir, 0700))" "if out, err := run" "n := node{dir, run()}" "n.proc.Stderr = os.Stderr" ]
      [ "func start(restart bool, dir" "if !restart { must(os.Mkdir(dir, 0700)) }"
        "if !restart { if out, err := run" "}; n := node{dir, run()}"
        "n.proc.Stderr = os.Stderr; if dir == follower { n.proc.Stderr = &watch{} }" ]
      (builtins.head (builtins.split "func main" (builtins.readFile ./peer-local.go)))
      + builtins.head (builtins.split "func main" (builtins.readFile ./peer-state.go.inc))
      + builtins.readFile ./peer-recovery.go.inc;
  });
  getc-peer-growth = getc-peer.overrideAttrs (_: {
    peerSource = builtins.replaceStrings
      [ "func start(dir" "must(os.Mkdir(dir, 0700))" "if out, err := run" "n := node{dir, run()}" "n.proc.Stderr = os.Stderr" ]
      [ "func start(restart bool, dir" "if !restart { must(os.Mkdir(dir, 0700)) }"
        "if !restart { if out, err := run" "}; n := node{dir, run()}"
        "n.proc.Stderr = os.Stderr; if dir == follower { n.proc.Stderr = &watch{} }" ]
      (builtins.head (builtins.split "func main" (builtins.readFile ./peer-local.go)))
      + builtins.head (builtins.split "func main" (builtins.readFile ./peer-state.go.inc))
      + builtins.replaceStrings [ "missing trie node" ] [ "Synchronisation failed, dropping peer" ]
        (builtins.head (builtins.split "func main" (builtins.readFile ./peer-recovery.go.inc)))
      + builtins.readFile ./peer-growth.go.inc;
  });
  getc-peer-boundary = getcWasp.overrideAttrs (_: {
    peerSource = builtins.replaceStrings
      [ "== 6 || len(fixture.Blocks) == 257" ]
      [ "== 64 || len(fixture.Blocks) == 65" ]
      (builtins.readFile ./peer-local.go);
    buildPhase = ''
      printf '%s' "$peerSource" > "$TMPDIR/peer.go"
      CGO_ENABLED=0 go build -trimpath -buildvcs=false -o "$TMPDIR/peer" "$TMPDIR/peer.go"
    '';
    installPhase = "install -Dm755 $TMPDIR/peer $out/bin/peer";
  });
  retc-wasp = retcWasp;
  retc-historical = import ./retc-historical.nix retcWasp;
  retc-strict = import ./retc-strict.nix retcWasp;
  retc-partner = import ./retc-partner.nix retcWasp;
  retc-pair = import ./retc-pair.nix retcWasp;
  retc-legacy = retcWasp.overrideAttrs (old: {
    postPatch = old.postPatch + ''
      # Only the legacy adapter admits this format. The execution engine
      # still validates post-execution consensus, state and final block hashes.
      substituteInPlace crates/eces-tests/src/exec.rs \
        --replace-fail 'if expected.len() != receipts.len() {' \
        'if !eip658 && expected.is_empty() && !hashes.is_empty() {
            if hashes.len() != receipts.len() {
                return Err(format!("{} receipts for {} transactions", receipts.len(), hashes.len()));
            }
            return Ok(());
        }
        if expected.len() != receipts.len() {'
      cat > crates/eces-tests/src/bin/retc-legacy.rs <<'EOF'
      ${builtins.readFile ./retc-legacy.rs}
      EOF
    '';
    buildPhase = ''
      cargo build --locked --offline --target x86_64-unknown-linux-gnu --release \
        -j "$NIX_BUILD_CORES" -p eces-tests --features eces-tests --bin retc-legacy
    '';
    postBuild = "";
    installPhase = "install -Dm755 target/x86_64-unknown-linux-gnu/release/retc-legacy $out/bin/retc-legacy";
  });
  retc-fields = retcWasp.overrideAttrs (old: {
    postPatch = old.postPatch + ''
      cat > crates/eces-tests/src/bin/nexus-fields.rs <<'EOF'
      ${builtins.readFile ./retc-fields.rs}
      EOF
    '';
    buildPhase = ''
      cargo build --locked --offline --target x86_64-unknown-linux-gnu --release \
        -j "$NIX_BUILD_CORES" -p eces-tests --features eces-tests --bin nexus-fields
    '';
    postBuild = "";
    installPhase = "install -Dm755 target/x86_64-unknown-linux-gnu/release/nexus-fields $out/bin/nexus-fields";
  });
  retc-hive = retcWasp.overrideAttrs (old: {
    postPatch = old.postPatch + ''
      cat >> crates/eces-tests/src/shim/run_case.rs <<'EOF'
      ${builtins.readFile ./retc-hive.rs}
      EOF
      cat > crates/eces-tests/src/bin/nexus-import.rs <<'EOF'
      ${builtins.readFile ./retc-import.rs}
      EOF
    '';
    buildPhase = ''
      cargo build --locked --offline --target x86_64-unknown-linux-gnu --release \
        -j "$NIX_BUILD_CORES" -p eces-tests --features eces-tests --bin nexus-import
      runHook postBuild
    '';
    postBuild = ''
      cargo test --locked --offline --target x86_64-unknown-linux-gnu --release \
        -j "$NIX_BUILD_CORES" --no-run --lib -p etc-network -p etc-sync
    '';
    installPhase = ''
      install -Dm755 target/x86_64-unknown-linux-gnu/release/nexus-import "$out/bin/nexus-import"
      for crate in etc_network etc_sync; do
        set -- target/x86_64-unknown-linux-gnu/release/deps/"$crate"-????????????????
        test "$#" -eq 1 && test -x "$1"
        install -Dm755 "$1" "$out/bin/$crate"
      done
    '';
  });
  fukuii-wasp-oci = pkgs.requireFile {
    name = "fukuii.oci";
    meta.license = pkgs.lib.licenses.asl20;
    sha256 = "sha256-Mw0ydSTNU7ROS+WJdSMor6BBh35ogDWMEqGVo7waT6o=";
    message = "Import the reviewed Fukuii OCI archive for ${inputs.fukuii-wasp.rev} offline.";
  };

  hive = hive "hive" "." "sha256-4MSOzMMvcWyywXdYqo3892/JFmmBvwwXa0DEm4YrM98=";
  # Offline Starlark checks and local devnet packages. No engine or clients.
  nexus-kurtosis = pkgs.buildGoModule {
    pname = "nexus-kurtosis";
    version = "0.1.0";
    src = ../kurtosis;
    vendorHash = "sha256-yjsyiyp9RkpdeVZI0FLZKAcAkUEef0wcjPdRqNPWtyY=";
    env.CGO_ENABLED = "0";
    preCheck = ''
      export WASP_FIXTURES=${pkgs.nexus.wasp-fixtures}
    '';
    postInstall = ''
      mv "$out/bin/kurtosis" "$out/bin/nexus-kurtosis"
      for package in devnet wasp; do
        install -Dm444 -t "$out/share/nexus-kurtosis/$package" "$package"/{kurtosis.yml,main.star}
      done
      install -Dm444 -t "$out/share/nexus-kurtosis/configs" configs/local-devnet.json
    '';
    meta.mainProgram = "nexus-kurtosis";
  };
  consensus-wasp = hive "consensus-wasp" "simulators/ethereum/consensus"
    "sha256-ezqCSInyg+ICJSHBsl9zdTuP5jsm/SWkaa8WIbvwUy4=";
  wasp-fixtures = pkgs.fetchurl {
    url = "https://github.com/classix-dev/ethereum-classic-execution-specs/releases/download/tests-wasp%40v0.1.0/fixtures.tar.gz";
    hash = "sha256-+fCf1d8HNXNhE+HDP4eoXrXOGoE7kLfm/Fxdu1tI0KQ=";
  };
}
