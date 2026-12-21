#!/usr/bin/env bash
# Reconstruct only the Getc closure in a local file cache from pre-staged inputs.
set -euo pipefail
cd "$(dirname "$0")/.."
dest=${1:-${NEXUS_INFRA:?Set NEXUS_INFRA}/artifacts/getc-build}
mkdir -p "$dest"
dest=$(realpath "$dest")
test ! -e "$dest/inputs.tar" || { echo "Input archive already exists" >&2; exit 1; }
tmp=$(mktemp -d "$dest"/stage.XXXXXXXX)
./nix/local derivation show --no-update-lock-file .#getc-wasp > "$tmp/recipe.json"
jq -er '.derivations|to_entries|if length!=1 then error("unexpected derivation count") else .[0] end |
  ("/nix/store/"+.key),(.value.env|.goModules,.nativeBuildInputs,.stdenv,(.builder|sub("/bin/bash$";"")))' \
  "$tmp/recipe.json" > "$tmp/roots"
mapfile -t roots < "$tmp/roots"
[[ ${#roots[@]} == 5 && ${roots[0]} == /nix/store/j9kdz6vcq8bpv8lvsyxgvfp21cj4wriq-getc-wasp-2619a5e.drv ]]
./nix/local store verify --recursive "${roots[@]}"
./nix/local copy --to "file://$tmp/cache?compression=zstd" "${roots[@]}"
tar --sort=name --mtime=@0 --owner=0 --group=0 -C "$tmp" -cf "$tmp/inputs.tar" cache roots
sha256sum "$tmp/inputs.tar"
mv "$tmp/inputs.tar" "$dest/inputs.tar"
