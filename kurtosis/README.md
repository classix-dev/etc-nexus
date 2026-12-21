# Kurtosis for a local ETC devnet

The [local devnet configuration](configs/local-devnet.json) lists Core-Geth,
Fukuii, Getc, NetC and RetC in one `clients` array. The [end-to-end test](devnet/main.star)
checks that each service sees the same successful transaction in the same
canonical block. The Nix build runs this plan **offline** with simulated
JSON-RPC replies. The live engine has not been tested or enabled.

## One file per network

Use [`configs/local-devnet.json`](configs/local-devnet.json) as the complete
argument file for the private chain. The checked-in transaction hash and
height are synthetic. For an approved run, replace both in a copy with
values from an already submitted local transaction.

| Argument | Value |
| --- | --- |
| `network` | Only `"local-devnet"` is accepted. The plan pins chain ID 133761 and the [etc-nix example][template] genesis. |
| `clients` | The complete list of two to five distinct local service names. The result preserves this order. |
| `tx_hash` | The lowercase, `0x`-prefixed 32-byte transaction hash. |
| `block_number` | The expected block height as a positive hexadecimal string such as `"0x42"`. |

All four fields are required. Every listed service must respond and pass
the same checks. For example, `"clients": ["fukuii", "retc"]` checks exactly
those two. Omitted services receive no requests. The plan rejects unknown
names, duplicates and unexpected arguments before scheduling any RPC.

## What Kurtosis controls

The [manifest](devnet/kurtosis.yml) names the package. [Kurtosis 1.23][run]
maps each key in a JSON or YAML `--args-file` to a named argument of
`run(plan, network, clients, tx_hash, block_number)`. Use one local file.
[Inline arguments take precedence][precedence] and can discard the entire
file. Nexus uses JSON so the [offline checker](#offline-build-and-tests)
can validate the same file.

`--enclave` selects a group of services managed by Kurtosis. It can create
an empty enclave if the name is missing. [Requests][request] require existing
services in that enclave, each with an internal HTTP port named `rpc` at
`/`. The plan creates no nodes, signs nothing and issues only read-only
RPC requests. The existing etc-nix NixOS mesh is separate.

**A shared devnet needs its own configuration.** Operators joining a chain
from other machines need agreed chain settings, peer discovery rules and
an approved way to expose P2P traffic. Adding a name to `clients` cannot
connect an external node. Keep RPC private. The current package rejects other
networks, peer addresses, RPC URLs and keys. No shared network is enabled.

## What the test checks

1. Check the chain ID and genesis on every selected service.
2. Wait up to 30 seconds per client for the receipt. Check the transaction
   hash, expected height and successful execution status.
3. Read the canonical block at that height. Require one occurrence of the
   transaction and confirm the receipt points to that block.
4. Require the same block hash and header state root on every client.
   Clients can have different latest heights. This check does not prove
   finality or independently recompute the state root.

The [offline tests](devnet_test.go) run the actual package with the
[Kurtosis plan double](recorded.star) and the same Starlark and
gojq versions as [Kurtosis 1.23.0][server]. They resolve references eagerly
and simulate a pending receipt and inclusion. The tests include a wrong
chain, RPC errors, timeouts, reverts, orphaned receipts, missing or duplicate
transactions, divergent blocks and divergent state roots. Real service
discovery, scheduling and connectivity still require an approved environment.

Keep the engine off in the development environment and the isolated VM. Even
`kurtosis run --dry-run` can create an enclave. Kurtosis can forward user
service ports by default. [`--no-connect`][forwarding] disables this forwarding
but cannot enforce network isolation. The
[feasibility review](../reports/261221_KURTOSIS_FEASIBILITY.md) explains
the network, runtime socket and image-pull constraints. Any live test needs
separate approval, independent isolation evidence and qualified builds.
Both packages install under `share/nexus-kurtosis/`. Neither contributes
to qualification totals.

The [etc-nix devnet already configures Spamoor][spamoor]. Its current
transaction profile uses legacy and access-list transactions. It could
provide a transaction to check later. This repository makes no changes
to the devnet, its transaction generator or its fork schedule.

## Isolated lab runs

A separate private lab runner can exercise the five
approved builds in one disposable container with loopback only. It uses
the etc-nix example genesis and Spiral rules. Core-Geth earns a block
reward and submits a transfer from a temporary account. Each follower
has to obtain the block from a peer. The runner records peer counts,
balances and raw RPC observations. It leaves the Kurtosis engine off.
Lab execution requires an approved scope, independent host evidence,
unchanged serial paths and the six readiness checks for every build.

Use the offline checker on a saved `observations.json` to repeat the
transaction checks without starting any service.

```sh
nexus-kurtosis replay-devnet < observations.json
```

The input contains `args` with the observed transaction and height, and
`observations` keyed by client. Each client supplies four JSON-RPC
envelopes named `chain`, `genesis`, `receipt` and `block`. The collector
requires successful HTTP or IPC exchanges. The [reader](observations.go)
passes the replies through the package's jq filters and Starlark assertions.
It reports `mode: recorded-devnet` and `qualification: false`. Replay
alone cannot establish where the data came from, validate peering or
prove finality. Only the lab runner can associate the observations with
the build identities, peer checks, runtime and container exit.

## Offline WASP handoff

Can a node that synced from a peer serve the same chain after that peer
disappears? [The separate handoff package](wasp/main.star) describes a six-block
experiment. Getc imports the blocks, Core-Geth syncs from Getc, then Getc
stops. NetC must start at genesis and catch up from Core-Geth alone.

**The checker validates synthetic observations only.** It never starts
clients, contacts the lab, signs transactions or writes campaign results.
An accepted trace shows that the supplied observations are consistent
with the scenario. It cannot establish that the handoff took place.

## Offline build and tests

From the repository root with the staged Nix inputs, verify the dependencies
before building. Set `NEXUS_NIX_STORE` to your absolute local store root.
The build runs both offline test suites and installs the configuration at
`share/nexus-kurtosis/configs/local-devnet.json`.

```sh
nexus_modules=$(./nix/local eval --no-update-lock-file --raw .#nexus-kurtosis.goModules.outPath)
nexus_fixtures=$(./nix/local eval --no-update-lock-file --raw .#wasp-fixtures.outPath)
./nix/local store verify --no-trust "$nexus_modules" "$nexus_fixtures"
out=$(./nix/local build --no-update-lock-file --no-link --print-out-paths .#nexus-kurtosis)
checker="$NEXUS_NIX_STORE$out/bin/nexus-kurtosis"
"$checker" check-config < kurtosis/configs/local-devnet.json
```

`check-config` reads one JSON object up to 64 KiB. It runs the package's
input checks without an engine, service lookup or network access. Success
reports `mode: config-only`, `qualification: false`, the network and the
exact client list. It cannot establish that the transaction exists.

To exercise the separate synthetic WASP handoff, use the same binary.

```sh
"$checker" preview | jq -r '.steps[] | [.phase, .action] | @tsv'
"$checker" example | "$checker" replay
```

The example uses synthetic timestamps. Replay emits a compact JSON
summary with `qualification: false`. For a negative control, change the
final state root and expect a nonzero exit with no result on stdout.

```sh
"$checker" example | jq '.checkpoints[5].nodes.netc.state_root = "wrong"' | "$checker" replay
```

## WASP trace contract

Use `example` for the complete input shape. Replay accepts one JSON object
on stdin, limited to 64 KiB. The scenario ID and fixture SHA-256 must
match. All six checkpoints must be present in order with increasing,
nonnegative integer `elapsed_ms` values within 180 seconds.

| Checkpoint | Required observation |
| --- | --- |
| `genesis` | Getc and Core-Geth have the fixture genesis and no peers. |
| `seeded` | Only Getc has imported the six blocks crossing WASP at height 5. |
| `first_sync` | Both nodes report the expected head and header state root and see only each other. |
| `disconnected` | Getc is stopped. Core-Geth retains the tip with zero peers. |
| `late_join` | NetC starts at genesis. Neither running client has a peer. |
| `handoff` | Core-Geth and NetC see only each other and agree with the fixture. Getc stays stopped. |

`starts` counts process starts since the beginning of the scenario.
`imports` counts blocks supplied locally, excluding blocks received from
peers. Each running node reports its entire `eth_peers` list and full-sync
mode. Missing or extra participants and fields are rejected. The historical
pair runs used independently seeded sources and cannot be joined into
one handoff trace.

## Handoff checker and development

The [Go checker](main.go) embeds the same `main.star` installed with
`kurtosis.yml` in `share/nexus-kurtosis/wasp`. It pins the
[Starlark interpreter used by Kurtosis 1.23.0][server] and implements
only string equality for `plan.verify`. The package entry point
`run(plan, trace = None)` previews the steps by default. Passing a trace
schedules assertions. The checker evaluates those assertions in process.
The Nix build checks the embedded expectations against the pinned WASP
archive and runs the rejection tests. With a prefilled Go module cache
the same tests can run from this directory using
`GOPROXY=off GOTOOLCHAIN=local WASP_FIXTURES=/path/to/fixtures.tar.gz go test ./...`.

[server]: https://github.com/kurtosis-tech/kurtosis/blob/0269cf512ef4829e0f83d01ff90996b329c265d1/core/server/go.mod
[run]: https://github.com/kurtosis-tech/kurtosis/blob/0269cf512ef4829e0f83d01ff90996b329c265d1/docs/docs/cli-reference/run.md#L34-L95
[precedence]: https://github.com/kurtosis-tech/kurtosis/blob/0269cf512ef4829e0f83d01ff90996b329c265d1/cli/cli/commands/run/run.go#L456-L464
[request]: https://github.com/kurtosis-tech/kurtosis/blob/0269cf512ef4829e0f83d01ff90996b329c265d1/docs/docs/api-reference/starlark-reference/plan.md#L423-L440
[forwarding]: https://github.com/kurtosis-tech/kurtosis/blob/0269cf512ef4829e0f83d01ff90996b329c265d1/docs/docs/cli-reference/run.md#L128
[spamoor]: https://github.com/classix-dev/etc-nix/blob/6a0a24022c78ad69c7d27f83dda75adb8a9319de/hosts/devnet/default.nix#L397-L500
[template]: https://github.com/classix-dev/etc-nix/blob/6a0a24022c78ad69c7d27f83dda75adb8a9319de/templates/devnet/flake.nix#L17-L24
