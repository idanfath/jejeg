/// <reference lib="webworker" />
// Detection worker (mode B): VideoFrames from MediaStreamTrackProcessor, FaceLandmarker at ~10 fps.
// Worker timers are not throttled in hidden tabs, so the 1 s 'stats' message doubles as the app's heartbeat.
import type { FaceLandmarker } from '@mediapipe/tasks-vision';
import { createLandmarker } from './landmarker';
import { extractFeatures } from './features';

type In =
  | { type: 'start'; readable?: ReadableStream<VideoFrame>; track?: MediaStreamTrack; fps: number }
  | { type: 'pause' } | { type: 'resume' } | { type: 'stop' };

const post = (m: unknown) => (self as DedicatedWorkerGlobalScope).postMessage(m);
let landmarker: FaceLandmarker | null = null;
let running = false, paused = false, processed = 0, received = 0, lastTs = -1, lastReport = performance.now();

setInterval(() => {
  const now = performance.now();
  post({ type: 'stats', t: Date.now(), fps: processed / ((now - lastReport) / 1000), received, paused });
  lastReport = now; processed = 0; received = 0;
}, 1000);

self.onmessage = async (ev: MessageEvent<In>) => {
  const msg = ev.data;
  if (msg.type === 'stop') { running = false; return; }
  if (msg.type === 'pause') { paused = true; return; }
  if (msg.type === 'resume') { paused = false; return; }
  try {
    landmarker ??= await createLandmarker(true);
    post({ type: 'ready' });
    let readable = msg.readable;
    // @ts-ignore MediaStreamTrackProcessor is not in the TS lib
    if (!readable && msg.track) readable = new MediaStreamTrackProcessor({ track: msg.track }).readable;
    if (!readable) throw new Error('no video stream');
    running = true;
    const interval = 1000 / msg.fps;
    let nextDue = 0;
    const reader = readable.getReader();
    while (running) {
      const { value: frame, done } = await reader.read();
      if (done || !frame) break;
      received++;
      try {
        if (paused) continue;
        const now = performance.now();
        if (now < nextDue - 5) continue;            // credit-based decimation to ~fps
        nextDue = Math.max(nextDue + interval, now); // no burst catch-up after a stall
        let ts = frame.timestamp / 1000;
        if (ts <= lastTs) ts = lastTs + 1;
        lastTs = ts;
        const res = landmarker.detectForVideo(frame, ts);
        processed++;
        post({ type: 'frame', t: Date.now(), f: extractFeatures(res, frame.displayWidth, frame.displayHeight) });
      } finally {
        frame.close();
      }
    }
    reader.cancel().catch(() => {});
    post({ type: 'ended' });
  } catch (e) {
    post({ type: 'error', message: String((e as Error)?.message ?? e) });
  }
};
