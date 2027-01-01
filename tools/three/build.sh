#!/bin/sh
# Make three.min.js in the repo root from the three.js release below. Needs node and npm; run from anywhere.
set -e
V=0.188.0; ROOT=$(cd "$(dirname "$0")/../.." && pwd); T=$(mktemp -d)
cp "$ROOT/tools/three/entry.js" "$T/"; cd "$T"; npm init -y >/dev/null; npm install --silent three@$V esbuild@0.28.2
npx esbuild entry.js --bundle --minify --format=iife --global-name=THREE --legal-comments=none --outfile=out.js --log-level=warning
{ echo "/* three.js $V, MIT licence, see three.LICENSE.txt. Bundled by tools/three/build.sh */"; cat out.js; } > "$ROOT/three.min.js"
cp node_modules/three/LICENSE "$ROOT/three.LICENSE.txt"; rm -rf "$T"; ls -l "$ROOT/three.min.js"
