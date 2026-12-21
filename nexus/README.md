# Offline Nexus coordinator

Run from etc-nexus with Python 3.11+ and the pinned sibling checkout.

```sh
python3 -B -m unittest nexus.test_control
work=$(mktemp -d)
python3 -B -m nexus "$work/checkpoint" --limit 3 > "$work/partial"
python3 -B -m nexus "$work/checkpoint" > "$work/resumed"
python3 -B -m nexus :memory: > "$work/fresh"
cmp "$work/resumed" "$work/fresh"
```

Use one writer per private local SQLite file. Each mock step commits a result
and any completion transition together. A new process pauses an interrupted
run. A zero limit inspects the staged campaign. The CLI creates fictional
evidence for each simulation. Never treat the database, flags, simulated
identity checks or report as containment or execution evidence.

The inventory reads committed blobs only. Its 36 functions are source selectors,
not expanded pytest parameters or filled EELS fixtures. Blocks 4/5/6 model the
test transition only. The mock hashes a selector and boundary metadata for
each candidate. Agreement is synthetic. No upstream client identity, release,
WASP implementation or compatibility is confirmed. The February Hive run
predates this work. The historical Nexus gitlinks pinned Core-Geth 4185df45, Hive 701402d1
and Nethermind plugin bc99146a. They establish no WASP readiness.

## Management boundary

The dev coordinator initiates each canonical JSON request to an in-process
lab double. The endpoint accepts only the reviewed manifest and fixed
operations. Step advances one synthetic job. There is no shell, network
transport, artifact unpacker or client launcher. Mock peer names are labels.
The SSH templates are inactive design inputs. The server denies all commands.
Do not install these files. A future direct connection must use a dedicated
dev-only private key, independently pinned VM host key, isolated SSH config,
source-restricted public key and a forced bounded protocol handler. Never
forward credentials or open a reverse path, shared mount or host login.

Before live integration obtain read-only community call evidence for all six
repositories and revisions, verify divergence and Besu provenance, stage the
pinned EELS tree, dependencies and reviewed artifacts offline, and generate
and checksum real fixtures twice. Keep sources, fixtures, artifacts, private
network data and results separate. Compare actual execution outcomes and
roots against expected fixtures as well as peers.

Deployment requires separate authorization. Require external default-deny
enforcement before boot, independently observed TAP and physical-boundary
canaries per handover, and approval bound to the boot, policy and artifacts.
Invalidate on restart, rule change or failure. An external interlock must
stop workloads immediately on enforcement loss, even without coordinator
requests. The mock checks on requests only. No host agent is assumed.

## Patch maintenance

Base etc-nexus 743c24a237b40d2e094702236ad8be7b85209eda. Replay the source
inventory first, then the coordinator and tests. Keep the spec and EELS pins
in campaign.py. On a deliberate update review the recipe, activation,
selectors and upstream lock before changing PIN or counts. Repeat the
offline tests and byte comparison above. The current full mock report SHA256
is 17de0e12c4199e97653baf7ac85333c7bef92d99bb1c993f5f929b6b3122ca0a.
