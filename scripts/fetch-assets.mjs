// Build-time asset staging (runs before vite build, locally and on Vercel):
// - copies MediaPipe WASM from node_modules into public/wasm
// - downloads face_landmarker.task into public/models (pinned URL)
// Assets are still SELF-HOSTED at runtime (served from our own origin); they're just not committed to git.
import fs from 'fs';
import path from 'path';

const WASM_SRC = 'node_modules/@mediapipe/tasks-vision/wasm';
const WASM_DST = 'public/wasm';
const MODEL_URL = 'https://storage.googleapis.com/mediapipe-models/face_landmarker/face_landmarker/float16/1/face_landmarker.task';
const MODEL_DST = 'public/models/face_landmarker.task';

fs.mkdirSync(WASM_DST, { recursive: true });
for (const f of fs.readdirSync(WASM_SRC)) {
  const src = path.join(WASM_SRC, f), dst = path.join(WASM_DST, f);
  if (!fs.existsSync(dst) || fs.statSync(dst).size !== fs.statSync(src).size) fs.copyFileSync(src, dst);
}
console.log('wasm:', fs.readdirSync(WASM_DST).join(', '));

if (!fs.existsSync(MODEL_DST) || fs.statSync(MODEL_DST).size < 1_000_000) {
  fs.mkdirSync(path.dirname(MODEL_DST), { recursive: true });
  const res = await fetch(MODEL_URL);
  if (!res.ok) throw new Error(`model download failed: ${res.status}`);
  fs.writeFileSync(MODEL_DST, Buffer.from(await res.arrayBuffer()));
}
console.log('model:', MODEL_DST, fs.statSync(MODEL_DST).size, 'bytes');
