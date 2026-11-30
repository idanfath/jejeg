// Build-time asset staging (runs before vite build, locally and on Vercel):
// - copies MediaPipe WASM from node_modules into public/wasm
// - downloads the face and pose models into public/models (pinned URLs)
// Assets are still SELF-HOSTED at runtime (served from our own origin); they're just not committed to git.
import fs from 'fs';
import path from 'path';

const WASM_SRC = 'node_modules/@mediapipe/tasks-vision/wasm';
const WASM_DST = 'public/wasm';
const MODELS = [
  ['https://storage.googleapis.com/mediapipe-models/face_landmarker/face_landmarker/float16/1/face_landmarker.task', 'public/models/face_landmarker.task'],
  // shoulders: the worker runs it next to the face model (src/engine/detect/shoulders.ts)
  ['https://storage.googleapis.com/mediapipe-models/pose_landmarker/pose_landmarker_lite/float16/1/pose_landmarker_lite.task', 'public/models/pose_landmarker_lite.task'],
];

if (process.env.VITE_ASSET_BASE) {
  // Served from a CDN (see src/engine/detect/assets.ts): nothing to stage, keeps deployments ~40 MB smaller.
  console.log('assets: from', process.env.VITE_ASSET_BASE, '(not copied into public/)');
  process.exit(0);
}

fs.mkdirSync(WASM_DST, { recursive: true });
for (const f of fs.readdirSync(WASM_SRC)) {
  const src = path.join(WASM_SRC, f), dst = path.join(WASM_DST, f);
  if (!fs.existsSync(dst) || fs.statSync(dst).size !== fs.statSync(src).size) fs.copyFileSync(src, dst);
}
console.log('wasm:', fs.readdirSync(WASM_DST).join(', '));

for (const [url, dst] of MODELS) {
  if (!fs.existsSync(dst) || fs.statSync(dst).size < 1_000_000) {
    fs.mkdirSync(path.dirname(dst), { recursive: true });
    const res = await fetch(url);
    if (!res.ok) throw new Error(`model download failed: ${res.status} ${url}`);
    fs.writeFileSync(dst, Buffer.from(await res.arrayBuffer()));
  }
  console.log('model:', dst, fs.statSync(dst).size, 'bytes');
}
