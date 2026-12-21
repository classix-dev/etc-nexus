# ETC Nexus dashboard

The dashboard joins client builds and test evidence. The local server reads a
private snapshot. The static report exports only reviewed fields.

## Development

From this directory, use Bun with the locked dependencies. On an offline
machine, stage them before running the checks.

```sh
bun install --frozen-lockfile --ignore-scripts
bun test
bun run build
```

The server and the collector use explicit absolute paths outside the checkout.
Do not put their values in a committed environment file.

| Variable | Consumer | Value |
| --- | --- | --- |
| `NEXUS_DATA` | Collector, server and static generator | Private snapshot file. Its parent directory must exist. |
| `NEXUS_INFRA` | Collector, inventory tools and log export | Private evidence root with the staged inputs, probe logs, artifacts and results. |
| `NEXUS_TELEMETRY` | Collector | Approved read-only executable. The collector passes the single argument `telemetry` and expects JSON on stdout. |
| `NEXUS_PRIVATE_TERMS` | Static generator and verifier | Nonempty file of local identifiers to reject, one literal per line. Include hostnames, aliases, private address ranges and path prefixes. Matches ignore case. |
| `PORT` | Server | Optional local port. Both server modes bind to IPv4 loopback. |

Run `bun collector.ts` and `bun run live` separately in an authorized
environment. The collector reads the baseline and candidate probe logs at
startup and refreshes the snapshot every three seconds. For a local UI with
hot reload use `bun run dev` with the same snapshot. The live API exposes
private telemetry. Keep it on loopback.

## Client and build history

TanStack Router handles the overview, client pages and build-specific routes.
The collector matches test evidence to the exact build ID, revision, OCI
identity and runner hashes. Two matching clean builds establish reproducibility.
CLI checks, inventory counts and simulations do not qualify a client.

A private five-client transfer is shown separately from the WASP suite totals.
Preparation never counts as a successful transfer. Agreement requires the
archived observations, receipts, canonical block, header state root, destination
balance, peer counts and replay result. The panel does not export raw RPC data,
private transport paths, error strings or client logs.

## Static report

Use a fresh snapshot and set the private terms file before export.

```sh
bun run ssg
bun verify-site.ts
```

Preview the generated report under `/report/` on the local server. The
verifier checks the expected routes, asset allowlist, links, log digests and
private metadata. Log records contain only reviewed diagnostics and case
identifiers. Keep the live bundle, telemetry API, evidence directories,
configuration, raw logs and local history out of the static package.
Deployment and credentials are managed separately.

## Failure details

Run `bun extract-hive.ts <campaign-directory>` against a reviewed campaign.
Inspect the output before replacing `src/hive-failures.json`. The dashboard
matches the build, revision, image, manifest, campaign timestamp and failure
counts. Only case identifiers and expected and observed block hashes belong
in this file.
