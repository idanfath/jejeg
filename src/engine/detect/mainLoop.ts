// Mode A: main-thread loop on the <video> element. Only used as a fallback while the tab is audible.
import { FrameAnalyzer } from './analyze';
import { createLandmarker } from './landmarker';
import { createPose } from './shoulders';
import type { Features } from '../types';

let analyzer: FrameAnalyzer | null = null, loading = false;
let lastTs = -1;

/** Loads the face model (required) and the pose model (optional, face-only without it) once, in parallel. */
function load() {
  if (analyzer || loading) return;
  loading = true;
  const pose = createPose(false).catch(() => null);
  createLandmarker(false)
    .then((lm) => { const a = analyzer = new FrameAnalyzer(lm); pose.then((p) => { if (p) a.pose = p; }); })
    .catch(() => { /* retried on the next start */ })
    .finally(() => { loading = false; });
}

export function startMainLoop(video: HTMLVideoElement, onFrame: (t: number, f: Features | null) => void) {
  load();
  let stopped = false, ticks = 0, windowStart = performance.now(), hz = 5;
  const timer = setInterval(() => {
    if (stopped || !analyzer || video.readyState < 2 || !video.videoWidth) return;
    let ts = performance.now();
    if (ts <= lastTs) ts = lastTs + 1;
    lastTs = ts;
    ticks++;
    const now = performance.now();
    if (now - windowStart >= 1000) { hz = (ticks * 1000) / (now - windowStart); ticks = 0; windowStart = now; }
    try { onFrame(Date.now(), analyzer.analyze(video, ts, video.videoWidth, video.videoHeight, now)); } catch { /* skip frame */ }
  }, 200);
  return {
    hz: () => (performance.now() - windowStart > 2500 ? 0 : hz),
    stop() { stopped = true; clearInterval(timer); },
  };
}
