---
name: hive-run
description: Check Hive and consensus simulator inputs for offline lab staging.
disable-model-invocation: true
---

# Prepare Hive

Read nix/README.md. Run `./nix/check` from the Nexus root and inspect
`./nix/local build --dry-run --no-link --no-update-lock-file .#hive .#consensus-wasp`.
Report missing dependencies. The Hive checkout is an immutable flake input.
Keep modifications in nix/hive-wasp.patch. Record the Hive revision and
patch alongside the client, fixture and simulator identities.

Never launch a simulator, client or Docker daemon on a connected development machine. Live runs
require a separately approved lab plan and verified isolation for the boot.
Use the collected Hive logs directory for HIVE_LOG_DIR when inspecting
historical runs.
