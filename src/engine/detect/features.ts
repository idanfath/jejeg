import type { Features } from '../types';

type Pt = { x: number; y: number };
interface Result {
  faceLandmarks: Pt[][];
  faceBlendshapes?: { categories: { categoryName: string; score: number }[] }[];
  facialTransformationMatrixes?: { data: number[] | Float32Array }[];
}

const DEG = 180 / Math.PI;

export function blinkScore(categories?: { categoryName: string; score: number }[]): number | null {
  if (!categories) return null;
  let l = 0, r = 0;
  for (const c of categories) {
    if (c.categoryName === 'eyeBlinkLeft') l = c.score;
    else if (c.categoryName === 'eyeBlinkRight') r = c.score;
  }
  return (l + r) / 2;
}

export function extractFeatures(res: Result, w: number, h: number): Features | null {
  const lm = res.faceLandmarks?.[0];
  if (!lm || lm.length < 400) return null;
  const P = (i: number): Pt => ({ x: lm[i].x * w, y: lm[i].y * h });
  const mid = (p: Pt, q: Pt): Pt => ({ x: (p.x + q.x) / 2, y: (p.y + q.y) / 2 });
  // 33/133 = one eye's corners, 362/263 = the other's; in a non-mirrored frame `a` is on the left.
  const a = mid(P(33), P(133)), b = mid(P(362), P(263)), nose = P(1);
  const iod = Math.hypot(b.x - a.x, b.y - a.y);
  if (iod < 4) return null;
  const ex = { x: (b.x - a.x) / iod, y: (b.y - a.y) / iod };
  const perp = { x: -ex.y, y: ex.x }; // points "down the face"
  const c = mid(a, b);
  const v = { x: nose.x - c.x, y: nose.y - c.y };
  const noseDrop = (v.x * perp.x + v.y * perp.y) / iod;
  let roll = Math.atan2(ex.y, ex.x) * DEG;

  let yaw: number;
  const m = res.facialTransformationMatrixes?.[0]?.data;
  if (m && m.length >= 16) {
    // column-major 4x4; third column = face forward axis. Magnitude only, so sign conventions don't matter.
    yaw = Math.atan2(Math.abs(m[8]), Math.abs(m[10])) * DEG;
    // True sideways tilt: how far the face's ear-to-ear axis (first column) points up or down in camera space.
    // The 2D eye-line angle also tilts when a turned head is pitched (camera off to the side, or face near the
    // frame edge), which made turning read as leaning. Sign matches the 2D angle (camera y is up, image y is down).
    roll = Math.atan2(-m[1], Math.hypot(m[0], m[2])) * DEG;
  } else {
    const side = Math.abs(v.x * ex.x + v.y * ex.y) / iod;
    yaw = Math.asin(Math.min(1, side / 0.6)) * DEG;
  }

  let x0 = 1, y0 = 1, x1 = 0, y1 = 0;
  for (const p of lm) { if (p.x < x0) x0 = p.x; if (p.x > x1) x1 = p.x; if (p.y < y0) y0 = p.y; if (p.y > y1) y1 = p.y; }

  // Turning the head shrinks the projected eye distance by cos(yaw). Undo that, or looking at a second
  // screen would read as "moved away from the camera" and leak into the slump score.
  const iodTrue = iod / Math.max(0.5, Math.cos(yaw / DEG));
  return {
    cx: c.x, cy: c.y, iod: iodTrue, noseDrop, roll, yaw,
    blink: blinkScore(res.faceBlendshapes?.[0]?.categories) ?? 0,
    box: [x0, y0, x1 - x0, y1 - y0],
  };
}
