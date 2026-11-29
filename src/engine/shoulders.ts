// Shoulders from MediaPipe PoseLandmarker (lite). Runs ~2x/s next to the face model; shoulders move slowly.
// Combined with the face reading by camera angle: see combine().
import { PoseLandmarker } from '@mediapipe/tasks-vision';
import { fileset } from './landmarker';
import { POSE_MODEL } from './assets';
import type { Deviation } from './types';

export interface ShoulderM {
  tilt: number;   // shoulder-line angle (deg); + = raw-right shoulder lower (same convention as face roll)
  neck: number;   // (shoulder mid y - ear mid y) / shoulder width: shrinks when the head sinks towards the shoulders
  cva: number;    // neck angle on the side facing the camera (deg); 90 = ear straight above shoulder
  vis: number;    // min shoulder visibility 0..1
}
export interface ShoulderBase { tilt: number; neck: number; cva: number }

export const POSE_EVERY_MS = 500;
export const SHOULDER_MIN_VIS = 0.5;
const SHOULDER_TILT_FULL = 7;   // deg of shoulder-line tilt = 1.0
const NECK_FULL = 0.15;         // 15% shorter neck = 1.0
const CVA_FULL = 10;            // 10 deg drop of the neck angle = 1.0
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

/** 0 = camera straight in front, 1 = fully at the side. From the face's yaw at calibration (you look at the screen). */
export const sideWeight = (calYaw: number) => Math.max(0, Math.min(1, (calYaw - 25) / 35));

export interface Combined extends Deviation { parts: { ws: number; faceSlump: number; cvaSlump: number; neckSlump: number; faceLean: number; shoulderLean: number } }

/**
 * Every signal is relative to its own calibration; the strongest one wins, each weighted by how well this camera
 * angle sees it. Shoulder tilt can't be seen from the side; neck length barely changes from the side; the side-view
 * neck angle is foreshortened by ~sin(angle) from a diagonal, so it is scaled back up.
 */
export function combine(face: Deviation, m: ShoulderM, b: ShoulderBase, calYaw: number, sens: number): Combined {
  const ws = sideWeight(calYaw), ang = (Math.max(calYaw, 20) * Math.PI) / 180;
  const cvaSlump = ws > 0 ? (((b.cva - m.cva) / CVA_FULL) * sens) / Math.max(0.5, Math.sin(ang)) : 0;
  const neckSlump = ws < 1 ? ((b.neck - m.neck) / b.neck / NECK_FULL) * sens * (1 - ws) : 0;
  const shoulderLean = -((m.tilt - b.tilt) / SHOULDER_TILT_FULL) * sens * (1 - ws);
  return {
    slump: Math.max(face.slump, cvaSlump, neckSlump),
    lean: Math.abs(shoulderLean) > Math.abs(face.lean) ? shoulderLean : face.lean,
    parts: { ws, faceSlump: face.slump, cvaSlump, neckSlump, faceLean: face.lean, shoulderLean },
  };
}
