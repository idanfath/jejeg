import type { Baseline, Deviation, Features, PostureState } from './types';
import { SHOULDER_MIN_VIS, combine } from './shoulders';

const median = (xs: number[]) => { const s = [...xs].sort((p, q) => p - q); const n = s.length; return n ? (n % 2 ? s[(n - 1) / 2] : (s[n / 2 - 1] + s[n / 2]) / 2) : NaN; };
const wrapDeg = (d: number) => ((d + 540) % 360) - 180;

/** Build the zero point from ~5 s of samples taken while the user sits straight. */
export function makeBaseline(samples: Features[], at = Date.now()): { baseline: Baseline; warnings: string[] } | null {
  if (samples.length < 10) return null;
  const k = <K extends keyof Features>(key: K) => median(samples.map((s) => s[key] as number));
  const blinkOpen = k('blink'); // median ignores the few frames caught mid-blink
  const baseline: Baseline = {
    cx: k('cx'), cy: k('cy'), iod: k('iod'), noseDrop: k('noseDrop'), roll: k('roll'), yaw: k('yaw'),
    blinkOpen, blinkThr: Math.min(0.55, Math.max(0.35, blinkOpen + 0.3)), at, v: 3, sh: null,
  };
  const sh = samples.map((s) => s.sh).filter((m) => m && m.vis >= SHOULDER_MIN_VIS);
  if (sh.length >= samples.length * 0.5) baseline.sh = { tilt: median(sh.map((m) => m!.tilt)), neck: median(sh.map((m) => m!.neck)), cva: median(sh.map((m) => m!.cva)) };
  const warnings: string[] = [];
  if (!baseline.sh) warnings.push('noshoulders');
  if (baseline.yaw > 35) warnings.push('side');
  if (blinkOpen > 0.3) warnings.push('eyes');
  if (median(samples.map((x) => x.box[1] + x.box[3])) > 0.85) warnings.push('low');
  const cys = samples.map((x) => x.cy), mean = cys.reduce((p, q) => p + q, 0) / cys.length;
  if (Math.sqrt(cys.reduce((p, q) => p + (q - mean) ** 2, 0) / cys.length) / baseline.iod > 0.25) warnings.push('moving');
  return { baseline, warnings };
}

/**
 * Deviation from the calibrated zero. Yaw is ignored on purpose (looking at a second screen is not slouching).
 * slump: head lower in frame + head closer (forward-head) + pitched down.
 * lean: sideways head tilt only. Sideways shifts are ignored: from the face alone a body leaning over looks the
 * same as simply sitting further left or right. Sign follows the mirrored preview (+ = tilted right as seen).
 */
export function deviation(f: Features, b: Baseline, sensitivity = 1): Deviation {
  const dy = (f.cy - b.cy) / b.iod;          // + = lower in frame
  const scale = f.iod / b.iod - 1;           // + = closer to camera
  const nd = f.noseDrop - b.noseDrop;        // + = pitched down
  const slump = (0.6 * (dy / 0.3) + 0.25 * (scale / 0.1) + 0.25 * (nd / 0.1)) * sensitivity;
  const lean = -(wrapDeg(f.roll - b.roll) / 12) * sensitivity; // roll + = raw-right eye lower = tilt to mirror-left
  // Shoulders seen now and at calibration: combine by camera angle (see shoulders.ts). Otherwise face only.
  if (b.sh && f.sh && f.sh.vis >= SHOULDER_MIN_VIS) { const c = combine({ slump, lean }, f.sh, b.sh, b.yaw, sensitivity); return { slump: c.slump, lean: c.lean }; }
  return { slump, lean };
}

/**
 * Smooths deviation and applies hysteresis.
 * When the face disappears right after moving down (or from the bottom edge of the frame), the user most likely
 * bent down out of view: that counts as slouching, not as being away. After LOST_DOWN_MAX it becomes 'absent'.
 */
export const LOST_DOWN_MAX = 120_000;

export class PostureTracker {
  state: PostureState = 'absent';
  smooth: Deviation | null = null;
  offFrame = false;           // true while we assume the head dropped below the frame
  private lastT = 0;
  private lostAt = 0;

  update(t: number, dev: Deviation | null, lostDown = false): PostureState {
    if (!dev) {
      this.lastT = t;
      if (!this.lostAt) this.lostAt = t;
      if (lostDown && t - this.lostAt < LOST_DOWN_MAX) {
        this.offFrame = true;
        this.smooth = { slump: Math.max(1.5, this.smooth?.slump ?? 0), lean: this.smooth?.lean ?? 0 };
        this.state = 'slouch';
      } else { this.offFrame = false; this.smooth = null; this.state = 'absent'; }
      return this.state;
    }
    this.offFrame = false; this.lostAt = 0;
    const dt = this.lastT ? Math.min(2000, Math.max(0, t - this.lastT)) : 0;
    this.lastT = t;
    const a = this.smooth ? 1 - Math.exp(-dt / 800) : 1;
    this.smooth = this.smooth
      ? { slump: this.smooth.slump + a * (dev.slump - this.smooth.slump), lean: this.smooth.lean + a * (dev.lean - this.smooth.lean) }
      : { ...dev };

    const s = this.smooth, L = Math.abs(s.lean);
    const slouch = s.slump > 1 || (this.state === 'slouch' && s.slump > 0.75);
    const lean = L > 1 || (this.state === 'lean' && L > 0.75);
    this.state = slouch ? 'slouch' : lean ? 'lean' : 'upright';
    return this.state;
  }

  reset() { this.state = 'absent'; this.smooth = null; this.offFrame = false; this.lastT = 0; this.lostAt = 0; }
}
