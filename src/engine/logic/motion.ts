/**
 * Phone/tablet movement while monitoring. The posture zero is only valid for the camera position it was
 * taken at, so when the device is shaken or lifted Jejeg pauses, waits for it to be still again, and compares
 * the direction of gravity with the one saved at calibration.
 *
 * Vectors are accelerationIncludingGravity in the "reaction" convention (device upright in portrait: y ≈ +9.8).
 */
export type Vec = [number, number, number];
export type MotionSens = 'loose' | 'mid' | 'strict';

/** shake: linear acceleration (m/s²), spin: rotation rate (deg/s), tol: tilt allowed before asking to recalibrate (deg) */
export const MOTION_SENS: Record<MotionSens, { shake: number; spin: number; tol: number }> = {
  loose: { shake: 3.0, spin: 90, tol: 15 },
  mid: { shake: 1.8, spin: 50, tol: 8 },
  strict: { shake: 1.0, spin: 25, tol: 4 },
};

const STILL_SHAKE = 0.45;  // m/s²
const STILL_SPIN = 10;     // deg/s
export const SETTLE_MS = 1500;

export interface MotionSample {
  t: number;
  /** accelerationIncludingGravity */
  g: Vec;
  /** acceleration without gravity, when the device reports it */
  lin: Vec | null;
  /** rotation rate (deg/s), when reported */
  rot: Vec | null;
}

export type MotionEvent = 'moved' | 'settled';

const len = (v: Vec) => Math.hypot(v[0], v[1], v[2]);
const sub = (a: Vec, b: Vec): Vec => [a[0] - b[0], a[1] - b[1], a[2] - b[2]];
const dot = (a: Vec, b: Vec) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
const cross = (a: Vec, b: Vec): Vec => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]];
const unit = (v: Vec): Vec => { const l = len(v) || 1; return [v[0] / l, v[1] / l, v[2] / l]; };

/** Angle between two gravity readings, degrees. */
export function angleDeg(a: Vec, b: Vec): number {
  return (Math.acos(Math.max(-1, Math.min(1, dot(unit(a), unit(b))))) * 180) / Math.PI;
}

/**
 * Where the spirit-level bubble sits for gravity `g` against the saved `ref`, in Level units
 * (1.0 = on the ring = exactly the tolerance). The plane is the one perpendicular to `ref`.
 */
export function bubble(ref: Vec, g: Vec, tolDeg: number): { x: number; y: number } {
  const r = unit(ref), d = sub(unit(g), r);
  // in-plane axes: the device's x axis (or y, if x is nearly along gravity, i.e. landscape) made perpendicular to ref
  const ax: Vec = Math.abs(r[0]) < 0.8 ? [1, 0, 0] : [0, 1, 0];
  const e1 = unit(sub(ax, [r[0] * dot(ax, r), r[1] * dot(ax, r), r[2] * dot(ax, r)]));
  const e2 = cross(r, e1);
  const k = (tolDeg * Math.PI) / 180;
  return { x: dot(d, e1) / k, y: -dot(d, e2) / k };
}

export class MotionGuard {
  /** smoothed gravity: the current "which way is down" */
  grav: Vec | null = null;
  private stillSince = 0;
  private lastT = 0;
  private moving = false;

  constructor(public sens: MotionSens = 'mid') {}

  /** Feed one sensor reading. Returns 'moved' when a shake starts, 'settled' once the device has been still for SETTLE_MS after one. */
  step(s: MotionSample): MotionEvent | null {
    this.lastT = s.t;
    const prev = this.grav;
    const gNow: Vec = s.lin ? sub(s.g, s.lin) : s.g;
    this.grav = prev ? [prev[0] * 0.8 + gNow[0] * 0.2, prev[1] * 0.8 + gNow[1] * 0.2, prev[2] * 0.8 + gNow[2] * 0.2] : gNow;
    // without a gravity-free reading, movement is the reading's distance from the smoothed gravity
    const shake = s.lin ? len(s.lin) : prev ? len(sub(s.g, prev)) : 0;
    const spin = s.rot ? len(s.rot) : 0;
    const th = MOTION_SENS[this.sens];

    if (shake > th.shake || spin > th.spin) {
      this.stillSince = 0;
      if (!this.moving) { this.moving = true; return 'moved'; }
      return null;
    }
    if (shake < STILL_SHAKE && spin < STILL_SPIN) {
      if (!this.stillSince) this.stillSince = s.t;
      if (this.moving && s.t - this.stillSince >= SETTLE_MS) { this.moving = false; return 'settled'; }
    } else this.stillSince = 0;
    return null;
  }

  /** still long enough that `grav` is a fair reading to save as the reference */
  get still() { return !this.moving && this.stillSince > 0; }
  /** how long the device has been still (0 while moving) */
  get stillMs() { return this.stillSince ? this.lastT - this.stillSince : 0; }
  get isMoving() { return this.moving; }

  /** within tolerance of the saved reference */
  matches(ref: Vec) { return !!this.grav && angleDeg(ref, this.grav) <= MOTION_SENS[this.sens].tol; }

  reset() { this.moving = false; this.stillSince = 0; }
}
