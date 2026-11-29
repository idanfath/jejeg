// Where the MediaPipe runtime and models are served from.
// Default: this site's own /wasm and /models (copied in by scripts/fetch-assets.mjs).
// With VITE_ASSET_BASE (e.g. https://cdn.zidanbox.com/jejeg) they come from that CDN instead, laid out as
//   <base>/tasks-vision-<version>/vision_wasm_{,module_}internal.{js,wasm}
//   <base>/models/face_landmarker/float16/1/face_landmarker.task
//   <base>/models/pose_landmarker_lite/float16/1/pose_landmarker_lite.task
// The CDN must send CORS headers for this site and Content-Type application/wasm / text/javascript.
export const TASKS_VISION_VERSION = '1.2.3';
/** Bytes the worker downloads before face tracking can start (module WASM + face model), for the progress bar. */
export const FIRST_LOAD_BYTES = 14_665_738 + 3_758_596; // keep in sync with package.json (@mediapipe/tasks-vision)

const BASE = (import.meta.env.VITE_ASSET_BASE as string | undefined)?.trim().replace(/\/+$/, '') || '';

/** Absolute URL (a function so this module also loads outside the browser, e.g. in tests). */
export const wasmBase = () => (BASE ? `${BASE}/tasks-vision-${TASKS_VISION_VERSION}` : new URL('/wasm', self.location.origin).href);
export const FACE_MODEL = BASE ? `${BASE}/models/face_landmarker/float16/1/face_landmarker.task` : '/models/face_landmarker.task';
export const POSE_MODEL = BASE ? `${BASE}/models/pose_landmarker_lite/float16/1/pose_landmarker_lite.task` : '/models/pose_landmarker_lite.task';
