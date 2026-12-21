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
exe=$6
[[ $exe == nethermind || $exe == Nethermind.EthereumClassic.Eces.Test ]]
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
cd "$guest_root/builds/netc/$digest"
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
gate
systemd-run --quiet --pipe --wait --collect -p MemoryMax=48G -p CPUQuota=2400% \
  -p RuntimeMaxSec=1200 -p PrivateNetwork=yes \
  "${nixcmd[@]}" build --no-link --max-jobs 6 --cores 24 -L "$drv^out" >&2
gate
cd "$store$out"
sha256sum "bin/$exe"
mapfile -t dlls < <(find . -type f -iname "$exe.dll")
test "${#dlls[@]}" = 1
printf '%s  %s.dll\n' "$(sha256sum "${dlls[0]}" | cut -d' ' -f1)" "$exe"
"${nixcmd[@]}" hash path --base16 .
