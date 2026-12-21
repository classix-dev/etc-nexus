# Claude Agent Instructions

This file contains context and instructions for AI agents working on this project.

## Evolving This Document

**This file (CLAUDE.md) should evolve over time.** When you encounter issues, gotchas, or discover important patterns:

1. **Document problems and solutions** - If you hit an error or unexpected behavior, add it to the "Lessons Learned" section below
2. **Update outdated information** - If instructions no longer work, fix them
3. **Add missing context** - If you needed information that wasn't here, add it for next time

This helps future sessions avoid repeating the same mistakes.

## Lessons Learned

### [RESOLVED] TTD and Fake PoW for Pre-Merge Tests (2026-01-27)

**Problem:** Consensus tests failed for two reasons:
1. TTD was always set (defaulted to max int) causing beacon sync mode
2. Tests with `SealEngine: "NoProof"` failed PoW verification

**Solution Applied:**
1. Modified `mapper.jq` to only set TTD when `HIVE_TERMINAL_TOTAL_DIFFICULTY` is explicitly provided
2. Added `HIVE_SKIP_POW` handling in `geth.sh` to enable `--fakepow` flag

### [RESOLVED] Unknown Flag: `--nocompaction` (2026-01-27)

**Problem:** `flag provided but not defined: -nocompaction`

**Solution:** Removed `--nocompaction` from `geth.sh` block import command.

### Core-geth Has `--fakepow` Flag

Core-geth supports `--fakepow` to skip PoW verification during block import. This is essential for running ethereum/tests consensus tests which use `SealEngine: "NoProof"`.

### Hive Environment Variables for core-geth

Key environment variables the client should handle:
- `HIVE_SKIP_POW` - Set when tests use NoProof seal engine (enable `--fakepow`)
- `HIVE_TERMINAL_TOTAL_DIFFICULTY` - Only set for post-merge tests
- `HIVE_CHAIN_ID`, `HIVE_NETWORK_ID` - Chain configuration
- `HIVE_FORK_*` - Fork block numbers

## Nix workflow

See [nix/README.md](nix/README.md). Use `./nix/check` in the configured development environment.
Client sources are locked inputs. Track local changes as patches under
`nix/`. The Hive source provides clients/ and simulators/ relative to
its own root. Logs and run evidence belong outside the immutable source.

Keep commits local. No remote writes, client execution in the development
environment, or deployment from the build workflow. Only explicitly approved tests
may run in the independently verified offline lab. Historical Hive commands
and compatibility notes do not authorize runs or establish WASP readiness.

## Documentation Pattern

**SITREP.md** is the **single source of truth** for current status:
- Current test progress and results
- What's working / broken
- Recent session updates
- **Operation Log** at the end: Reverse chronological log of completed work

**TODO.md** contains **only future work**:
- Planned next steps
- Known issues to address
- Future features/improvements
- NO current progress, NO resolved items

**README.md** is a brief overview:
- Links to SITREP.md for status
- Links to TODO.md for plans
- NO duplication of status or progress

**When work is completed:**
1. Remove from TODO.md
2. Add entry to Operation Log in SITREP.md (reverse chronological)
3. Skills update SITREP.md with progress; TODO.md is manually curated

## Available Skills

Project-specific skills are defined in `.claude/skills/`:

- `/pickup` - Resume work from previous session: load SITREP.md, TODO.md, summarize state
- `/handoff` - Prepare for context handoff: sync docs, update promptlog, commit (run when context is full)
- `/sync-docs [--commit]` - Synchronize SITREP.md (status) and TODO.md (future plans only)
- `/wrapup [message]` - Update prompt log and commit all changes (run at end of significant sessions)
- `/promptlog` - Generate PROMPTLOG.md from session history
- `/hive-run [simulator] [--client name]` - Check Nix Hive inputs for offline lab staging
- `/hive-progress [--update]` - Check progress of running Hive tests and update SITREP.md
- `/hourly-monitor [--max-iterations N]` - Start automated hourly loop to monitor tests, update SITREP.md, and commit
- `/report <topic>` - Create structured reports with Discord-friendly summaries

**End of session:** Run `/wrapup` to commit changes, or `/handoff` if context is full and work will continue in a new session.

## References

- [Hive Documentation](https://github.com/ethereum/hive/tree/master/docs)
- [ETC Community Call #45](https://cc.ethereumclassic.org/calls/45) - Background on Hive for ETC
- [ECIP-1120](https://ecips.ethereumclassic.org/ECIPs/ecip-1120)
- [ECIP-1121](https://ecips.ethereumclassic.org/ECIPs/ecip-1121)
