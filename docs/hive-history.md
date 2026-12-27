# Early Hive testing on Ethereum Classic

These notes describe the Hive forks and fixture collections used in early
2026, before WASP qualification. The suite sizes are historical inventory
counts. See the [current dashboard](https://nexus.classix.dev/) for results
by build and the [project overview](../README.md) for the current test suites.

## Reports

- [Hive test analysis](../HIVE-TEST-ANALYSIS.md)
- [Legacy Cancun results](../reports/260202_LEGACY_CANCUN_RESULTS.md)
- [Three-client consensus comparison](../reports/260211_CONSENSUS_ETC_RESULTS.md)
- [Nethermind ETC plugin fork](../reports/260217_NETHERMIND_PLUGIN_FORK.md)
- [Project status at the time](../SITREP.md)

## Fork changes

The Hive fork was six commits ahead of upstream. It added definitions for
three ETC clients.

- `core-geth` included a genesis mapper, `--fakepow` support and a total
  terminal difficulty fix for pre-Merge tests.
- `besu-etc` mapped Atlantis, Agharta, Phoenix, Thanos, Magneto, Mystique
  and Spiral.
- `nethermind-etc` used the [nethermindEtc/nethermind](https://github.com/nethermindEtc/nethermind)
  binary with the ETC plugin.

The `consensus-etc` suite selected ETC-compatible forks from Frontier through
Berlin and targeted clients with the `etc` role. The file `etc_forks.go`
mapped ETC fork settings to environment variables.

The Core-Geth mirror was identical to upstream. It provided a stable
reference for Hive builds.

The Nethermind ETC plugin was one commit ahead of the
[upstream releases](https://github.com/ETCCooperative/nethermind-etc-plugin/releases).
Both `EthashChainSpecEngineParametersBase` and Nethermind's built-in engine
registered the name `Ethash`, producing the error “Multiple seal engines in
chain spec”. Removing `IChainSpecEngineParameters` from the base class left
only `EtchashChainSpecEngineParameters` registered as `Etchash`.

## Legacy ETH suites

| Suite | Directory | Tests | Coverage |
| --- | --- | ---: | --- |
| `legacy` | `LegacyTests/Constantinople/BlockchainTests` | 32,616 | Constantinople era |
| `legacy-cancun` | `LegacyTests/Cancun/BlockchainTests` | 111,983 | Through Cancun |
| `consensus` | `BlockchainTests` | 1,148 | Cancun and Prague |

## Historical fork compatibility

The Hive configuration used the following mappings for this campaign.

| ETH Fork | ETC Equivalent | Supported |
|----------|----------------|-----------|
| Frontier | Frontier | Yes |
| Homestead | Homestead | Yes |
| EIP150 (Tangerine) | Die Hard | Yes |
| EIP158 (Spurious) | Gotham | Yes |
| Byzantium | Atlantis | Yes |
| Constantinople | Agharta | Yes |
| Petersburg | Agharta | Yes |
| Istanbul | Phoenix | Yes |
| Berlin | Magneto | Yes |
| London | Spiral | Partial |
| Paris (Merge) | N/A | No |
