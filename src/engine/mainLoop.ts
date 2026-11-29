// Mode A: main-thread loop on the <video> element. Only used as a fallback while the tab is audible.
import type { FaceLandmarker } from '@mediapipe/tasks-vision';
import { createLandmarker } from './landmarker';
import { extractFeatures } from './features';
import type { Features } from './types';

let lmPromise: Promise<FaceLandmarker> | null = null;
let lastTs = -1;

export function startMainLoop(video: HTMLVideoElement, onFrame: (t: number, f: Features | null) => void) {
  lmPromise ??= createLandmarker(false).catch((e) => { lmPromise = null; throw e; });
  let stopped = false, ticks = 0, windowStart = performance.now(), hz = 5;
  const timer = setInterval(async () => {
    if (stopped) return;
    const lm = await lmPromise;
    if (!lm || stopped || video.readyState < 2 || !video.videoWidth) return;
    let ts = performance.now();
    if (ts <= lastTs) ts = lastTs + 1;
    lastTs = ts;
    ticks++;
    const now = performance.now();
    if (now - windowStart >= 1000) { hz = (ticks * 1000) / (now - windowStart); ticks = 0; windowStart = now; }
    try { onFrame(Date.now(), extractFeatures(lm.detectForVideo(video, ts), video.videoWidth, video.videoHeight)); } catch { /* skip frame */ }
  }, 200);
  return {
    hz: () => (performance.now() - windowStart > 2500 ? 0 : hz),
    stop() { stopped = true; clearInterval(timer); },
  };
}
