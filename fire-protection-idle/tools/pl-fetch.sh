#!/usr/bin/env bash
# Download a finished PixelLab image job (no-auth job URL) to assets/pixellab/<name>.png. Usage: pl-fetch.sh <job_id> <name>
set -euo pipefail
id="$1"; name="$2"; out="$(dirname "$0")/../assets/pixellab/$name.png"
for i in $(seq 1 40); do
  code=$(curl -s -o "$out.tmp" -w '%{http_code}' "https://api.pixellab.ai/mcp/images/$id/download")
  if [[ "$code" == "200" ]]; then mv "$out.tmp" "$out"; python3 -c "import sys;d=open('$out','rb').read();print('$name', int.from_bytes(d[16:20],'big'),'x',int.from_bytes(d[20:24],'big'), len(d),'bytes')"; exit 0; fi
  sleep 5
done
rm -f "$out.tmp"; echo "timeout $name ($code)"; exit 1
