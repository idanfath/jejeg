// Mode A: main-thread loop on the <video> element. Only used as a fallback while the tab is audible.
import type { FaceLandmarker, PoseLandmarker } from '@mediapipe/tasks-vision';
import { createLandmarker } from './landmarker';
import { extractFeatures } from './features';
import { POSE_EVERY_MS, createPose, shoulderMetrics, type ShoulderM } from './shoulders';
import type { Features } from './types';

let lmPromise: Promise<FaceLandmarker> | null = null;
let lastTs = -1;
let pose: PoseLandmarker | null = null, poseLoading = false;

export function startMainLoop(video: HTMLVideoElement, onFrame: (t: number, f: Features | null) => void) {
  lmPromise ??= createLandmarker(false).catch((e) => { lmPromise = null; throw e; });
  if (!pose && !poseLoading) { poseLoading = true; createPose(false).then((p) => { pose = p; }).catch(() => {}); }
  let stopped = false, ticks = 0, windowStart = performance.now(), hz = 5;
  let sh: { m: ShoulderM | null; t: number } = { m: null, t: 0 };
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
    try {
      const w = video.videoWidth, h = video.videoHeight;
      if (pose && now - sh.t >= POSE_EVERY_MS) sh = { m: shoulderMetrics(pose.detectForVideo(video, ts).landmarks?.[0], w, h), t: now };
      const f = extractFeatures(lm.detectForVideo(video, ts), w, h);
      if (f) f.sh = now - sh.t < 1500 ? sh.m : null;
      onFrame(Date.now(), f);
    } catch { /* skip frame */ }
  }, 200);
  return {
    hz: () => (performance.now() - windowStart > 2500 ? 0 : hz),
    stop() { stopped = true; clearInterval(timer); },
  };
}
