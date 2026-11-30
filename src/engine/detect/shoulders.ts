// Shoulders from MediaPipe PoseLandmarker (lite). Runs ~2x/s next to the face model; shoulders move slowly.
// Combined with the face reading by camera angle: see combine() in posture.ts.
import { PoseLandmarker } from '@mediapipe/tasks-vision';
import { fileset } from './landmarker';
import { POSE_MODEL } from './assets';
import type { ShoulderM } from '../types';

export const POSE_EVERY_MS = 500;
const DEG = 180 / Math.PI;

export async function createPose(inModuleWorker: boolean) {
  return PoseLandmarker.createFromOptions(await fileset(inModuleWorker), {
    baseOptions: { modelAssetPath: POSE_MODEL, delegate: 'CPU' },
    runningMode: 'VIDEO', numPoses: 1,
  });
}

type Pt = { x: number; y: number; visibility?: number };
export function shoulderMetrics(lm: Pt[] | undefined, w: number, h: number): ShoulderM | null {
  if (!lm || lm.length < 13) return null;
  const P = (i: number) => ({ x: lm[i].x * w, y: lm[i].y * h, v: lm[i].visibility ?? 0 });
  const ls = P(11), rs = P(12), le = P(7), re = P(8);
  const sw = Math.hypot(ls.x - rs.x, ls.y - rs.y);
  if (sw < 10) return null;
  const tilt = Math.atan2(ls.y - rs.y, ls.x - rs.x) * DEG;
  const neck = ((ls.y + rs.y) / 2 - (le.y + re.y) / 2) / sw;
  const useL = ls.v + le.v >= rs.v + re.v;
  const s = useL ? ls : rs, e = useL ? le : re;
  const cva = Math.atan2(s.y - e.y, Math.abs(e.x - s.x)) * DEG;
  return { tilt, neck, cva, vis: Math.min(ls.v, rs.v) };
}
