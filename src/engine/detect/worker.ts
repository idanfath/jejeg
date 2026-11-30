/// <reference lib="webworker" />
// Detection worker (mode B): VideoFrames from MediaStreamTrackProcessor, FaceLandmarker at ~10 fps.
// Worker timers are not throttled in hidden tabs, so the 1 s 'stats' message doubles as the app's heartbeat.
import { FrameAnalyzer } from './analyze';
import { createLandmarker } from './landmarker';
import { createPose } from './shoulders';

type In =
  | { type: 'start'; readable?: ReadableStream<VideoFrame>; track?: MediaStreamTrack; fps: number }
  | { type: 'pause' } | { type: 'resume' } | { type: 'stop' };

const post = (m: unknown) => (self as DedicatedWorkerGlobalScope).postMessage(m);

// Count the bytes of the big downloads (WASM runtime, models) as MediaPipe streams them, so the UI can show
// progress on a first visit. The body is passed through untouched; nothing is downloaded twice.
const dl = { loaded: 0, total: 0, done: false };
const rawFetch = self.fetch.bind(self);
self.fetch = async (input: RequestInfo | URL, init?: RequestInit) => {
  const res = await rawFetch(input, init);
  const url = typeof input === 'string' ? input : input instanceof URL ? input.href : input.url;
  if (dl.done || !res.ok || !res.body || !/\.(wasm|task)(\?|$)/.test(url)) return res;
  dl.total += Number(res.headers.get('content-length')) || 0;
  const count = new TransformStream<Uint8Array, Uint8Array>({ transform(chunk, c) { dl.loaded += chunk.byteLength; c.enqueue(chunk); } });
  return new Response(res.body.pipeThrough(count), { status: res.status, statusText: res.statusText, headers: res.headers });
};
const dlTimer = setInterval(() => { if (dl.done) clearInterval(dlTimer); else post({ type: 'progress', loaded: dl.loaded, total: dl.total }); }, 400);
let analyzer: FrameAnalyzer | null = null;
// Shoulders are optional: if the pose model fails to load, detection carries on face-only.
let poseLoading = false;
const loadPose = (a: FrameAnalyzer) => { if (poseLoading) return; poseLoading = true; createPose(true).then((p) => { a.pose = p; post({ type: 'pose', ok: true }); }).catch((e) => post({ type: 'pose', ok: false, message: String(e?.message ?? e) })); };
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
    const a = analyzer ??= new FrameAnalyzer(await createLandmarker(true));
    dl.done = true;
    post({ type: 'ready' });
    loadPose(a);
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
        const f = a.analyze(frame, ts, frame.displayWidth, frame.displayHeight, now);
        processed++;
        post({ type: 'frame', t: Date.now(), f, dims: [frame.displayWidth, frame.displayHeight] });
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
