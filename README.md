<p align="center">
  <img src="dashboard/mark.svg" width="76" height="76" alt="">
</p>

<h1 align="center">ETC Nexus</h1>

<p align="center"><strong>Build, test and compare Ethereum Classic clients.</strong></p>

<p align="center">
  <a href="https://nexus.classix.dev/">Dashboard</a> &nbsp;
  <a href="https://nexus.classix.dev/tests">Tests</a> &nbsp;
  <a href="https://nexus.classix.dev/benchmarks">Benchmarks</a> &nbsp;
  <a href="https://nexus.classix.dev/reports">Reports</a>
</p>

ETC Nexus brings reproducible builds, consensus tests, peer-to-peer networking
and local devnet experiments together in one repository. Select a client to
explore its builds, test history and failures.

[Betc](https://nexus.classix.dev/clients/betc) ·
[Core-Geth](https://nexus.classix.dev/clients/core-geth) ·
[Fukuii](https://nexus.classix.dev/clients/fukuii) ·
[Getc](https://nexus.classix.dev/clients/getc) ·
[NetC](https://nexus.classix.dev/clients/netc) ·
[RetC](https://nexus.classix.dev/clients/retc)

## What can you test?

| Area | What to check |
| --- | --- |
| [Nix builds](nix/README.md) | Do clean builds match, and does the OCI image contain the verified binary? |
| [Native WASP](https://github.com/classix-dev/ethereum-classic-execution-specs/releases/tag/tests-wasp%40v0.1.0) | Does the client validate transactions and produce the expected state across fork activation? |
| [Hive](nix/hive-local.go) | Can the packaged client import the fixture blocks and reach the expected chain head? |
| [Consensus and legacy](docs/hive-history.md) | Which earlier ETC rules and legacy Ethereum test cases does the client support? |
| [P2P sync](nix/cross-peer.go) | Can two clients connect and sync to the same block hash and state root? |
| [Kurtosis](kurtosis/README.md) | Do local devnet clients agree that a transaction succeeded in the same canonical block? |
| [Benchmarks](https://nexus.classix.dev/benchmarks) | How do throughput, elapsed time, CPU and memory compare for the same workload? |

Native and Hive runners can exercise the same fixture, so adding their totals
would count some cases twice. Betc currently has a baseline package only.
The [test guide](https://nexus.classix.dev/about) explains coverage gaps.

## Local devnet testing with Kurtosis

The [local devnet config](kurtosis/configs/local-devnet.json) lists every
participant in one `clients` array. Core-Geth, Fukuii, Getc, NetC and RetC
must agree on the transaction's canonical block and state root.

The [Kurtosis package](kurtosis/devnet/main.star) checks existing services
on the private example chain. [Validate the config offline](kurtosis/README.md#offline-build-and-tests)
with `nexus-kurtosis check-config`. The Nix build tests the example with
simulated RPC replies. Live execution requires a separately approved local
environment. Shared networks are outside this configuration.

## Develop offline

A normal checkout contains the source tree. The [flake](flake.nix) and
[lock file](flake.lock) pin [etc-nix](https://github.com/classix-dev/etc-nix),
client revisions and Hive. The [Nexus overlay](nix/packages.nix) defines the
packages and fixture hashes. No Git submodules are required.

Set `NEXUS_NIX_STORE` to the absolute path of the staged local store root.
These commands verify the package graph and cached inputs, then preview a
Getc build without running a client.

```sh
./nix/check
./nix/local build --no-link --dry-run --no-update-lock-file .#getc-wasp
```

Use the [mock coordinator](nexus/README.md) to exercise checkpoint recovery
and the [dashboard guide](dashboard/README.md) to explore recorded runs.
Keep client execution in the independently verified, isolated lab. Each
live test scope requires approval.

## Background

Nexus builds on [Ethereum Hive](https://github.com/ethereum/hive).
[ETC Community Call #45](https://cc.ethereumclassic.org/calls/45) covers the
original adaptation for ETC. The [Hive history](docs/hive-history.md) records
the early client changes, fork mappings and results.

## License

MIT
