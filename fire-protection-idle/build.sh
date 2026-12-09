#!/usr/bin/env bash
# Bundle TypeScript + JSON data into ONE self-contained HTML file: play/fire-chief-idle.html
set -euo pipefail
cd "$(dirname "$0")"
mkdir -p play
npx --yes esbuild src/main.ts --bundle --format=iife --target=es2019 --minify=false --outfile=play/game.js --log-level=warning
sed -i 's#</script#<\\/script#g' play/game.js
node tools/wrap-html.mjs play/game.js play/fire-chief-idle.html
rm -f play/game.js
ls -l play/fire-chief-idle.html
