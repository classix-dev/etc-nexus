#!/usr/bin/env bash
set -eu
mkdir -p public
cp index.html mark.svg public/
bun build src/main.tsx --outdir public --minify
bun build src/style.css --outdir public --entry-naming main.css --asset-naming "[name].[ext]"
