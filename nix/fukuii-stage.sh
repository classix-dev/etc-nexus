#!/usr/bin/env bash
set -euo pipefail
cd "$(dirname "$0")/.."
dest=${1:-${NEXUS_INFRA:?Set NEXUS_INFRA}/artifacts/fukuii-build}
mkdir -p "$dest"
tmp=$(mktemp -d "$dest"/stage.XXXXXXXX)
./nix/local derivation show --no-update-lock-file .#fukuii-wasp > "$tmp/recipe.json"
jq -er '.derivations|to_entries|if length!=1 then error("unexpected derivation count") else .[0] end |
  ("/nix/store/"+.key),(.value.env|.src,.jdk,.compiler,.libraries,.stdenv,(.builder|sub("/bin/bash$";"")))' "$tmp/recipe.json" > "$tmp/roots"
mapfile -t roots < "$tmp/roots"
[[ ${#roots[@]} == 7 && ${roots[0]} == /nix/store/*-fukuii-wasp-88fc548.drv ]]
./nix/local store verify --recursive "${roots[@]}"
./nix/local copy --to "file://$(realpath "$tmp")/cache?compression=zstd" "${roots[@]}"
tar --sort=name --mtime=@0 --owner=0 --group=0 -C "$tmp" -cf "$tmp/inputs.tar" cache roots
sha256sum "$tmp/inputs.tar"
