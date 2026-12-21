# ETC Nexus

Read the [project guide](README.md), [Nix guide](nix/README.md) and any
operator-provided handover and isolation record before working with a live lab.
Keep fixture discovery, synthetic checks, CLI probes, native tests, networking
and end-to-end transfers distinct in every report.

## Source and privacy

- Inspect the branch, index, working tree, hooks and push configuration before
  editing. Preserve other contributors' work. Keep commits local and scoped.
  Do not publish, push, upload credentials or trigger remote jobs.
- Keep machine names, addresses, boot IDs, independent verification records,
  private configuration, deployment scripts and raw logs outside source
  control. Examples and rejection tests must use synthetic data.
- Keep the pinned flake and its lock file together. Package overrides belong
  in `nix/packages.nix`. Review the Hive patch on every rebase. Preserve the
  libraries, headers and fixed-output hashes needed for offline builds.
- Use `./nix/local` with an explicit local store. Run `./nix/check` and the dry
  run in the Nix guide. Check build hooks and verify staged inputs first.
  Fixed-output derivations can otherwise attempt downloads.

## Execution boundaries

Use a connected development environment for source edits, mock tests, input
staging, offline compile checks and result collection. Never run a blockchain
client, node or native client test binary there. Heavy builds and separately
approved client workloads belong in the isolated VM. Keep the physical host
out of development. Do not change its networking, management paths, services
or lifecycle. Leave operator sessions and dashboard services alone unless
the user specifically requested work on them.

Before dispatch, require independent host verification covering the current
boot, isolation enforcement and both private management channels. Check guest
identity, interfaces, routes and idle containers. Stop on a changed relay,
restart, missing proof, enforcement loss or failed check. A guest-only check
cannot extend an earlier authorization. Never enable egress, attach an
interface, forward ports, install a host agent or mount writable shared data.

Stage only reviewed, credential-free inputs. Build offline in fresh sandboxed
stores with signature checks, no remote builders or substituters, and bounded
resources. Keep compilation and client execution separate. Requalify every
new image. Use only preloaded images with pulling disabled, no networking
or discovery, read-only inputs, dropped capabilities, no new privileges and
bounded CPU, memory and runtime. Use only `--help` for Fukuii CLI probes.

Follow the approved test scope. Require all six readiness checks on each
exact build before campaign or devnet execution. Preserve the build identity,
fixture selectors, input digests, private logs, exit codes, timing and evidence
hashes. Report missing, ambiguous, skipped, unsupported and failed checks
separately. The [dashboard guide](dashboard/README.md) describes static export
and privacy validation.
