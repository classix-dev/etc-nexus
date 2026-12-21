# Kurtosis for ETC interoperability

21 December 2026 · Research only · No runtime or lab changes

**Keep the current runners.** Kurtosis is worth considering for scenarios
where several independently packaged clients join, leave and recover.
Its [Starlark plan][plan] can start services, wait for assertions and stop
individual nodes. Native fixtures, Hive and existing loopback pairs already
have deterministic inputs and verdicts. Adding an engine to those runs would
add startup cost without testing a new behavior.

**Stock Kurtosis is incompatible with the current lab rules.** Start with
an offline Starlark scenario and a mock. If a live test is later approved,
try it in the existing loopback harness first. Consider the Kurtosis engine
when independent container lifecycles become a requirement.

## A test that would add coverage

Can Core-Geth serve a chain it acquired over the wire after the original
source goes away? The saved `go-cross` and `netc-cross` full-sync results
in the private campaign archive show that the two individual hops passed
with the same fixture, genesis, final block hash and header state root.
Those runs seeded each source separately. They do not establish that the
combined handoff works.

| Step | Action | Evidence required |
| --- | --- | --- |
| Seed | Initialize Getc and Core-Geth at the fixture genesis. Import all six RLP blocks into Getc alone. | Getc is at block 6. Core-Geth is at genesis. Both have zero peers. |
| Sync | Connect Core-Geth only to Getc in full-sync mode. | Observe the intended ETH peer and verify both heads and header state roots against the fixture. |
| Handoff | Stop Getc and check that Core-Geth has no peers. Start NetC at genesis without supplying it any blocks. | NetC sees only Core-Geth. Core-Geth keeps its synced data without reimporting the chain. |
| Verify | Wait for NetC to reach block 6 within a fixed deadline. | Require the expected block hash and header state root on both survivors, the exact peer set and proof that Getc stayed down. |

Use the [pinned WASP archive](../nix/packages.nix) and the following selector for the handoff test.

`blockchain_tests/for_spiraltowaspat5/wasp/activation/base_fee_is_zero_at_activation.json`.
The file SHA-256 is `e3dfa7ba38b08a2e545c7b298c0e6d0b7fb5beca0056a006e8d08256a7e88a4f`.
This is a `NoProof` transition at block 5 on chain ID 61. It measures
full-sync interoperability. Mining, proof verification and SNAP state
transfer require separate evidence.

## How the pieces fit

- **etc-nexus** would own the scenario, expected observations and offline
  tests. Mock a successful handoff, an unexpected peer, a missing disconnect,
  a timeout and a wrong root at the correct height. Package this as a local
  `kurtosis.yml` and `main.star` under `kurtosis/`. Only after runtime approval
  add `plan.add_service`, bounded `plan.wait` checks and `plan.stop_service`.
  A small in-container adapter can report peer and chain data over local
  IPC via `plan.exec`. Keep administrative RPC off the network.
- **Nix** would continue to produce the binaries and qualified OCI images.
  The [Getc](../nix/getc-oci-guest.py) and [Core-Geth](../nix/core-geth-oci-guest.py)
  images default to `--version`. [The Go pair](../nix/cross-peer.go)
  requires only `lo` and [NetC](../nix/NetcPartner.cs) uses loopback and
  file signals. Separate containers need dedicated adapters. Preserve the
  existing checks and requalify any changed images. Use preloaded images
  in [ServiceConfig][service], avoiding [in-package builds][nix-build].
- **The private runner** would retain dispatch, isolation checks, deadlines, cleanup
  and independent scoring. Require all six readiness checks
  for each exact build. Store a separate scenario result under
  `results/campaigns/interop/<run-id>/` with build and image identities,
  fixture and plan hashes, peer observations, timing, resource usage, exit
  status and hashed private logs. Count one scenario and keep setup time
  separate from sync time. Require independent confirmation of convergence.

Use [ethpandaops/ethereum-package][ethereum] as a reference for participant
configuration. Its [default genesis flow][genesis] targets Ethereum execution
and consensus layers, and it includes [remote imports][imports]. An ETC
package can stay local and supply the exact fork configuration, fixture
blocks and verdicts without a beacon chain or validators.

## Why a live pilot is blocked

This analysis uses the source of [Kurtosis 1.23.0][release] and
ethereum-package `676b35b7`. Neither runtime was started.

| Area | Finding | Requirement for a future pilot |
| --- | --- | --- |
| Networking | The [Podman backend][podman] uses the Docker API and requests a [bridge][bridge] with [`Internal: false`][network]. [`--no-connect`][flags] controls user port forwarding. | Preserve today's loopback-only gate. A different topology needs separate approval, a disposable NIC-less environment and fresh independent isolation evidence. No egress, forwarding, discovery, NAT, public bootnodes or published ports. |
| Privileges | The [engine][engine] and [API container][api] mount the runtime socket. Podman mode requests [disabled labeling and unconfined AppArmor][labels]. The backend leaves [PID limits][pids] and [capability drops and read-only root][security] unset or disabled. | Prove isolation of the control services from clients, no credentials or runtime socket in clients, read-only inputs and root, dropped capabilities, no new privileges and bounded resources. Stock settings fall short. |
| Offline operation | Image modes are [`always` and `missing`][modes]. A cache miss [attempts a pull][pull]. Startup also creates [Vector and Traefik][helpers]. | Pin and verify the entire runtime and helper inventory. Disable [telemetry][metrics]. Reject missing or mismatched images before startup and independently prohibit pulls. Verify teardown after cancellation as well as success. |

Offline evaluation found no Kurtosis package in the pinned Nexus outputs
or composed overlay at the time of review. The [upstream flake][flake] supplies a
development shell. A future runtime would need a pinned CLI and matching
engine, API and helper images. Even [`run --dry-run`][dry] obtains an
enclave, and [`lint`][lint] invokes Docker. Follow the
[mock coordinator](../nexus/README.md) approach and keep checks in-process.

[plan]: https://github.com/kurtosis-tech/kurtosis/blob/0269cf512ef4829e0f83d01ff90996b329c265d1/docs/docs/api-reference/starlark-reference/plan.md
[service]: https://github.com/kurtosis-tech/kurtosis/blob/0269cf512ef4829e0f83d01ff90996b329c265d1/docs/docs/api-reference/starlark-reference/service-config.md
[nix-build]: https://github.com/kurtosis-tech/kurtosis/blob/0269cf512ef4829e0f83d01ff90996b329c265d1/container-engine-lib/lib/backend_impls/docker/docker_manager/docker_manager.go#L1471-L1494
[ethereum]: https://github.com/ethpandaops/ethereum-package/blob/676b35b7ba2948121387b3793fb0464d76c5b5c1/README.md#L5-L14
[genesis]: https://github.com/ethpandaops/ethereum-package/blob/676b35b7ba2948121387b3793fb0464d76c5b5c1/src/participant_network.star#L76-L106
[imports]: https://github.com/ethpandaops/ethereum-package/blob/676b35b7ba2948121387b3793fb0464d76c5b5c1/src/prometheus/prometheus_launcher.star#L1-L3
[release]: https://github.com/kurtosis-tech/kurtosis/releases/tag/1.23.0
[podman]: https://github.com/kurtosis-tech/kurtosis/blob/0269cf512ef4829e0f83d01ff90996b329c265d1/docs/docs/guides/running-in-podman.md
[bridge]: https://github.com/kurtosis-tech/kurtosis/blob/0269cf512ef4829e0f83d01ff90996b329c265d1/container-engine-lib/lib/backend_impls/docker/docker_manager/docker_manager.go#L60-L62
[network]: https://github.com/kurtosis-tech/kurtosis/blob/0269cf512ef4829e0f83d01ff90996b329c265d1/container-engine-lib/lib/backend_impls/docker/docker_manager/docker_manager.go#L262-L287
[flags]: https://github.com/kurtosis-tech/kurtosis/blob/0269cf512ef4829e0f83d01ff90996b329c265d1/docs/docs/cli-reference/run.md#L128-L132
[engine]: https://github.com/kurtosis-tech/kurtosis/blob/0269cf512ef4829e0f83d01ff90996b329c265d1/container-engine-lib/lib/backend_impls/docker/docker_kurtosis_backend/engine_functions/create_engine.go#L282-L294
[api]: https://github.com/kurtosis-tech/kurtosis/blob/0269cf512ef4829e0f83d01ff90996b329c265d1/container-engine-lib/lib/backend_impls/docker/docker_kurtosis_backend/docker_kurtosis_backend_api_container_functions.go#L195-L212
[labels]: https://github.com/kurtosis-tech/kurtosis/blob/0269cf512ef4829e0f83d01ff90996b329c265d1/container-engine-lib/lib/backend_impls/docker/docker_manager/docker_manager.go#L1942-L1950
[pids]: https://github.com/kurtosis-tech/kurtosis/blob/0269cf512ef4829e0f83d01ff90996b329c265d1/container-engine-lib/lib/backend_impls/docker/docker_manager/docker_manager.go#L1986-L1990
[security]: https://github.com/kurtosis-tech/kurtosis/blob/0269cf512ef4829e0f83d01ff90996b329c265d1/container-engine-lib/lib/backend_impls/docker/docker_manager/docker_manager.go#L2036-L2057
[modes]: https://github.com/kurtosis-tech/kurtosis/blob/0269cf512ef4829e0f83d01ff90996b329c265d1/api/protobuf/core/api_container_service.proto#L113-L116
[pull]: https://github.com/kurtosis-tech/kurtosis/blob/0269cf512ef4829e0f83d01ff90996b329c265d1/container-engine-lib/lib/backend_impls/docker/docker_manager/docker_manager.go#L1380-L1407
[helpers]: https://github.com/kurtosis-tech/kurtosis/blob/0269cf512ef4829e0f83d01ff90996b329c265d1/container-engine-lib/lib/backend_impls/docker/docker_kurtosis_backend/engine_functions/create_engine.go#L105-L148
[metrics]: https://github.com/kurtosis-tech/kurtosis/blob/0269cf512ef4829e0f83d01ff90996b329c265d1/docs/docs/advanced-concepts/kurtosis-config.md#L20-L23
[flake]: https://github.com/kurtosis-tech/kurtosis/blob/0269cf512ef4829e0f83d01ff90996b329c265d1/flake.nix#L1-L23
[dry]: https://github.com/kurtosis-tech/kurtosis/blob/0269cf512ef4829e0f83d01ff90996b329c265d1/cli/cli/commands/run/run.go#L463-L487
[lint]: https://github.com/kurtosis-tech/kurtosis/blob/0269cf512ef4829e0f83d01ff90996b329c265d1/cli/cli/commands/lint/lint.go#L120-L151
