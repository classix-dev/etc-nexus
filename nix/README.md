# Nexus Nix inputs

The flake targets x86_64 Linux. It exports the same derivations under
`packages.x86_64-linux` and the composed overlay's `pkgs.nexus`. Use
`./nix/local` with `NEXUS_NIX_STORE` set to the absolute path of a staged
local store root. The wrapper selects this store explicitly,
disables remote builders and substitutes, and requests offline mode.
Nix offline mode alone does not block network access by fixed-output
builders. Only use pre-staged inputs here. Never run a client on a connected development machine.

## Verification

From the repository root, with the staged store present:

```sh
./nix/check
./nix/local build --no-link --dry-run --no-update-lock-file .#getc-wasp
```

The check evaluates all packages and verifies the content of cached
release archives, selected source trees, the reviewed OCI, fixture archive
and Go dependency trees. It does not compile, install, deploy or run tests.
The dry run lists missing builds. Obtain reviewed offline store closures
for missing toolchains before removing `--dry-run`. A fresh checkout needs
the locked source trees and dependencies imported from an offline cache.
For a local archive, use `./nix/local store add --mode flat FILE` with the
original filename. The content hash determines the resulting store path.
For offline Go vendoring, use `go mod vendor` with GOPROXY=off in each
module using a populated cache. Copy Getc's static library or
Core-Geth's EVMC headers and loader as shown in the modPostBuild hook
in packages.nix. Import the resulting vendor directory with
`store add --name NAME`, using the basename after the store hash in
`./nix/local eval --raw .#getc-wasp.goModules.outPath` or its equivalent.

## Packages

| Family | Baseline | WASP |
| --- | --- | --- |
| Fukuii | `fukuii` 0.15.8 | `fukuii-wasp` uses libraries staged from the reviewed `fukuii-wasp-oci` archive |
| Core-Geth | `core-geth` 1.12.23 | `core-geth-wasp` includes bin/core-geth and bin/fixtures |
| Retc | `retc` 4308435 | `retc-wasp` builds the node only |
| Getc | `getc` 1.17.11-etc.2 | `getc-wasp` includes bin/getc and bin/fixtures |
| Betc | `betc` 26.6.1-etc | No candidate |
| Netc | `netc` 2.3.0.2 | `netc-wasp` is the Nethermind 2.3.0 release source with the ETC plugin, `netc-eces` its test runner |

The `wasp-fixtures` output pins the Classix tests-wasp@v0.1.0 archive.
The [`nexus-kurtosis` package](../kurtosis/README.md) tests the
[local devnet configuration](../kurtosis/configs/local-devnet.json) against
in-memory RPC responses. Use `nexus-kurtosis check-config` with a JSON file
on stdin to validate the participant list and transaction inputs offline.
The separate synthetic three-client handoff uses the pinned archive.
Neither check starts an engine or blockchain client.

The `hive` and `consensus-wasp` binaries use separate Go modules from
IstoraMandiri/hive at 701402d1. Both apply hive-wasp.patch, the reviewed diff
against that revision. The unpatched source
and client definitions are available through `hive.src`. Keep mutable
logs and results out of the Nix store. Existing lab images and evidence
remain independent of this build graph. A new build needs its own image
digest, adapter checks and lab qualification before replacing any image.

## Updating pins

The historical gitlinks have been replaced by pinned Nix sources.
Review any fork-specific behavior before comparing historical runs.
The etc-nix pin tracks main at 1d2c4eb (Fukuii PR #8 merged). The flake
shares the staged nixpkgs revision across overlays. Retc uses its Rust
platform with fixed hashes for the three Git dependencies in Cargo.lock.

On rebase, review upstream changes. Change
the relevant input revision and refresh the lock from reviewed snapshots.
Refresh release hashes, vendor hashes and Cargo hashes alongside the
corresponding revisions. Reapply the Hive patch to the new source and
check both modules. Repeat the checks above and preserve old run manifests.
Keep changes local and leave all publications and remote writes disabled.

The Wasp clients follow each repository's `forks/wasp`. NetC has two pins:
Nethermind in `flake.nix`, unpatched, and the plugin in `netc-plugin.nix`.

The `*-reference.json` files, and the derivations, input digests and lock
digest in the staging and rebuild scripts, still describe the builds of
2026-12-19. They change only with a reviewed lab run, and until then those
scripts refuse the current pins.

## Private runner settings

Build and probe scripts need site-specific inputs. The repository supplies no
working endpoints or authorizations. Keep all configuration, evidence,
management tools and lock files outside the checkout.

- `NEXUS_NIX_STORE` is the absolute local store root used by `./nix/local`.
- `NEXUS_INFRA` is the private directory containing `artifacts`, `reference`
  and `results`. Input staging tools must run only on the development side.
- `NEXUS_RUNNER` points to a private JSON file with the following fields.
  Only authorized operators should provision this file and its executables.

| Field | Required value |
| --- | --- |
| `boot`, `guestName`, `guestRoot` | Independently verified boot UUID, expected guest name and absolute guest directory |
| `evidence`, `evidenceSha256` | Absolute path to the independent isolation record containing that boot and its reviewed SHA-256 |
| `expires` | UTC authorization deadline in integer Unix seconds |
| `lock` | Existing absolute path to the shared dispatch lock. A sibling `STOP` file inhibits dispatch. |
| `verify` | Absolute path to the site verifier. It checks scope, enforcement, stop policy and continuity of both private management paths. |
| `status` | Absolute path to the read-only telemetry tool. Its `status` operation must return JSON with `boot` and `net`. |
| `shell` | Absolute path to the authenticated, isolated guest management tool accepting a single command argument |

The verifier receives a JSON object on stdin containing `scope`, `boot`,
`guestName`, `guestRoot`, `evidenceSha256` and `expires`. Valid scopes take the
form `build:<component>` or `probe:<client>`. Only after independent review
may the verifier return the same fields with `approved` set to true.
The coordinator separately checks the evidence digest, authorization window,
guest identity, both network views, routes and idle state. Stop on a mismatch.
No example configuration grants permission to run a workload.

Test the gate without any guest or network access.

```sh
python3 -B -m unittest discover -s nix -p 'test_runner.py'
```

## Getc reproducibility

The reference for Getc 2619a5e is [getc-reference.json](getc-reference.json).
It records two clean sandboxed builds, the pinned derivation and input
digests, plus SHA-256 for bin/getc, bin/fixtures and the canonical NAR of
the entire output. Matching paths alone cannot establish reproducibility.
Both builds use the same x86_64 Linux VM and toolchain.

The approved staging flow uses signed cache.nixos.org closures imported
read-only into the development store. The required direct toolchain inputs
are stdenv, bash and Go from the evaluated derivation. Keep vendor and
source inputs content-addressed. With these present, the only build in a
dry run for .#getc-wasp should be Getc itself.

1. When the archive is absent, run `bash nix/getc-stage.sh` in the development environment.
   To verify repacking, give it a new empty directory. Compare its SHA-256
   with inputSha256 in the reference. Keep cached inputs under
   `$NEXUS_INFRA/artifacts/getc-build/`.
2. After independent isolation verification and build authorization, run
   `python3 -IB nix/getc-rebuild.py --externally-verified-boot UUID` with
   Python 3.11 or newer. Supply the verified boot UUID. The boot flag is an
   operator assertion and cannot establish hypervisor policy on its own.
3. The coordinator transfers the reviewed archive over the serial channel,
   verifies the digest, imports into two fresh guest stores with signature
   checks, and compares the results. Each build is limited to 24 cores,
   48 GiB and 20 minutes. Logs and build.json are kept in
   `$NEXUS_INFRA/results/builds/getc/<UTC timestamp>/`. Guest stores are
   retained under `<guestRoot>/builds/getc/<archive hash>/`.
4. On revision changes review the build phases, lock, input closure, pinned
   derivation in the staging script and reference separately. Preserve the
   previous evidence. No client or test binary is run by this workflow.

### Standalone Getc OCI and CLI evidence

After separate approval for the CLI probe and independent verification of the
current isolated lab boot, run from the repository root with the same boot
and both clean stores used for the pinned reproduction.

```sh
python3 -IB nix/getc-oci.py --externally-verified-boot "$VERIFIED_BOOT"
```

The guest compares both runtime layers, imports the archive locally and
runs only Getc --version by image ID with networking disabled. The guest
keeps the archive under `<guestRoot>/artifacts/getc-nix/`. The coordinator
writes `oci.json` beside `build.json` in the private build directory.
The dashboard matches the revision, build ID and all three output hashes.
The original three smoke cases used the reproduced Nix binaries mounted
read-only in the earlier image. Packaging does not rerun those cases.

### Fukuii WASP

The overlay compiles the pinned Fukuii Scala sources with Dotty and JDK 25.
It generates BuildInfo locally. The hashes describe this Nix recipe and do
not establish equivalence with upstream sbt output.

On the staging machine, fukuii-inputs.py verifies staged compiler jars against
fukuii-compiler.sha256 and extracts third-party runtime jars from the
pinned OCI archive, excluding the client modules. Run nix/fukuii-stage.sh
to verify and package the inputs with the workspace Nix store. Record the
archive SHA-256 and derivation from the staging directory.

Only after independent isolation verification, fukuii-rebuild.py accepts
the verified boot, seal digest, archive, archive digest and derivation.
It takes the campaign lock for the two offline guest builds. Compare both
attempts' jar, launcher and NAR hashes with fukuii-reference.json. Packaging
and qualification apply separately to each build and image. Require all
six checks before campaign dispatch.
