#!/usr/bin/env bash
# Sent on stdin over the pinned serial channel. One fresh store per attempt.
set -euo pipefail
guest_name=${1:?}
guest_root=${2:?}
shift 2
boot=$1
digest=$2
attempt=$3
drv=$4
out=$5
[[ $digest =~ ^[a-f0-9]{64}$ && $attempt =~ ^[0-9TZ-]+$ ]]
gate() {
  test "$(hostname)" = "$guest_name"
  test "$(cat /proc/sys/kernel/random/boot_id)" = "$boot"
  test "$(ls /sys/class/net)" = lo
  test "$(wc -l < /proc/net/route)" -eq 1
  test -z "$(awk '$NF!="lo"' /proc/net/ipv6_route)"
  running=$(podman ps -q)
  test -z "$running"
}
gate
cd "$guest_root/builds/retc/$digest"
echo "$digest  inputs.tar" | sha256sum -c - >&2
store=$PWD/$attempt
mkdir "$store"
nixcmd=(nix --extra-experimental-features nix-command --store "$store" --offline
  --option sandbox true --option builders "" --option substituters "" --option require-sigs true)
"${nixcmd[@]}" copy --from "file://$PWD/cache" --all 2>"$store/import.log" || {
  tail "$store/import.log" >&2
  exit 1
}
mapfile -t roots < roots
test "${roots[0]}" = "$drv"
"${nixcmd[@]}" store verify --recursive "${roots[@]}" 2>"$store/verify.log" || {
  tail "$store/verify.log" >&2
  exit 1
}
test ! -e "$store$out"
# Never dispatch a fixed-output fetch in the isolated store.
"${nixcmd[@]}" build --no-link --dry-run "$drv^out" 2>"$store/plan"
mapfile -t todo < <(grep -E '^  /nix/store/.*[.]drv$' "$store/plan" | sed 's/^  //')
test "${#todo[@]}" = 973
test "$(grep -E '^  /nix/store/.*[.]drv$' "$store/plan" | LC_ALL=C sort | sha256sum | cut -d' ' -f1)" = 97bb27f6e9df0ccc53a1a791f8ee76051691a7f88003d415c70ee23560a8e20a
for path in "${todo[@]}"; do
  if grep -qE '"(sha256|r:sha256|sha512|r:sha512)","[a-f0-9]{64,128}"' "$store$path"; then
    echo "Unstaged fixed output: $path" >&2
    exit 1
  fi
done
gate
systemd-run --quiet --pipe --wait --collect -p MemoryMax=76G -p CPUQuota=2800% \
  -p RuntimeMaxSec=5400 -p PrivateNetwork=yes \
  "${nixcmd[@]}" build --no-link --max-jobs 12 --cores 28 -L "$drv^out" >&2
gate
cd "$store$out"
sha256sum bin/retc bin/nexus-eces
"${nixcmd[@]}" hash path --base16 .
