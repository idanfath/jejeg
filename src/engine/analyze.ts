// One detection step, shared by the worker (VideoFrame) and the main-thread fallback (<video>):
// face on every call; shoulders every POSE_EVERY_MS (they move slowly), attached to the face reading while fresh.
import type { FaceLandmarker, PoseLandmarker } from '@mediapipe/tasks-vision';
import { extractFeatures } from './features';
import { POSE_EVERY_MS, shoulderMetrics, type ShoulderM } from './shoulders';
import type { Features } from './types';

type Source = Parameters<FaceLandmarker['detectForVideo']>[0];
const SHOULDERS_FRESH_MS = 1500;

export class FrameAnalyzer {
  /** Optional: set once the pose model has loaded. Without it detection is face-only. */
  pose: PoseLandmarker | null = null;
  private poseAt = -Infinity;
  private poseTs = -1;
  private sh: { m: ShoulderM | null; t: number } = { m: null, t: -Infinity };

  constructor(private face: FaceLandmarker) {}

  /** ts: strictly increasing video timestamp (ms) for MediaPipe; w/h: frame size in px. */
  analyze(src: Source, ts: number, w: number, h: number, now = performance.now()): Features | null {
    if (this.pose && now - this.poseAt >= POSE_EVERY_MS && ts > this.poseTs) {
      this.poseAt = now; this.poseTs = ts;
      try { this.sh = { m: shoulderMetrics(this.pose.detectForVideo(src, ts).landmarks?.[0], w, h), t: now }; } catch { /* skip */ }
    }
    const f = extractFeatures(this.face.detectForVideo(src, ts), w, h);
    if (f) f.sh = now - this.sh.t < SHOULDERS_FRESH_MS ? this.sh.m : null;
    return f;
  }
}
