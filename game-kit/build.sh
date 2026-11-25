#!/usr/bin/env bash
# Bundle the TypeScript demo into one self-contained HTML file (play/game.html).
# No zip, so it can be opened directly on a phone.
set -euo pipefail

ROOT="$(cd "$(dirname "$0")" && pwd)"
cd "$ROOT"
mkdir -p play

npx --yes esbuild src/main.ts \
  --bundle \
  --format=iife \
  --target=es2020 \
  --outfile=play/game.js \
  --log-level=info

node tools/wrap-html.mjs play/game.js play/game.html
rm -f play/game.js
echo "Built play/game.html"
