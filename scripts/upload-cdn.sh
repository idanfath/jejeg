#!/usr/bin/env bash
# Upload the MediaPipe runtime + models to R2 for VITE_ASSET_BASE (layout: src/engine/detect/assets.ts).
# Usage: scripts/upload-cdn.sh [bucket/prefix]   (default zidanbox/jejeg). Needs `npx wrangler login` once.
set -euo pipefail
cd "$(dirname "$0")/.."
DEST="${1:-zidanbox/jejeg}"
V=$(node -p "require('./node_modules/@mediapipe/tasks-vision/package.json').version")
CC="public, max-age=31536000, immutable"
node scripts/fetch-assets.mjs >/dev/null  # make sure public/wasm and public/models are staged
put() { npx -y wrangler@4 r2 object put "$DEST/$1" --file "$2" --content-type "$3" --cache-control "$CC" --remote; }
for f in public/wasm/*.wasm; do put "tasks-vision-$V/$(basename "$f")" "$f" application/wasm; done
for f in public/wasm/*.js;   do put "tasks-vision-$V/$(basename "$f")" "$f" text/javascript; done
put models/face_landmarker/float16/1/face_landmarker.task public/models/face_landmarker.task application/octet-stream
put models/pose_landmarker_lite/float16/1/pose_landmarker_lite.task public/models/pose_landmarker_lite.task application/octet-stream
echo "done: https://cdn.zidanbox.com/${DEST#*/}/tasks-vision-$V/"
