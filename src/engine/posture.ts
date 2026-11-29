import type { Baseline, Deviation, Features, PostureState } from './types';

const median = (xs: number[]) => { const s = [...xs].sort((p, q) => p - q); const n = s.length; return n ? (n % 2 ? s[(n - 1) / 2] : (s[n / 2 - 1] + s[n / 2]) / 2) : NaN; };
const wrapDeg = (d: number) => ((d + 540) % 360) - 180;

/** Build the zero point from ~5 s of samples taken while the user sits straight. */
export function makeBaseline(samples: Features[], at = Date.now()): { baseline: Baseline; warnings: string[] } | null {
  if (samples.length < 10) return null;
  const k = <K extends keyof Features>(key: K) => median(samples.map((s) => s[key] as number));
  const blinkOpen = k('blink'); // median ignores the few frames caught mid-blink
  const baseline: Baseline = {
    cx: k('cx'), cy: k('cy'), iod: k('iod'), noseDrop: k('noseDrop'), roll: k('roll'), yaw: k('yaw'),
    blinkOpen, blinkThr: Math.min(0.55, Math.max(0.35, blinkOpen + 0.3)), at,
  };
  const warnings: string[] = [];
  if (baseline.yaw > 35) warnings.push('side');
  if (blinkOpen > 0.3) warnings.push('eyes');
  return { baseline, warnings };
}

/**
 * Deviation from the calibrated zero. Yaw is ignored on purpose (looking at a second screen is not slouching).
 * slump: head lower in frame + head closer (forward-head) + pitched down. lean: sideways tilt.
 */
export function deviation(f: Features, b: Baseline, sensitivity = 1): Deviation {
  const dy = (f.cy - b.cy) / b.iod;          // + = lower in frame
  const scale = f.iod / b.iod - 1;           // + = closer to camera
  const nd = f.noseDrop - b.noseDrop;        // + = pitched down
  const slump = (0.6 * (dy / 0.3) + 0.25 * (scale / 0.1) + 0.25 * (nd / 0.1)) * sensitivity;
  const lean = (wrapDeg(f.roll - b.roll) / 12) * sensitivity;
  return { slump, lean };
}

/** Smooths deviation, applies hysteresis, and watches for the camera being moved. */
export class PostureTracker {
  state: PostureState = 'absent';
  smooth: Deviation | null = null;
  cameraMoved = false;
  private lastT = 0;
  private lowAt = 0;          // last time the raw magnitude was near zero
  private highSince = 0;      // when the raw magnitude went far out (0 = not out)
  private highSamples: number[] = [];

  update(t: number, dev: Deviation | null): PostureState {
    if (!dev) { this.smooth = null; this.state = 'absent'; this.lastT = t; this.highSince = 0; return this.state; }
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

    this.watchCamera(t, Math.hypot(dev.slump, dev.lean));
    return this.state;
  }

  // A real slouch builds up over seconds. A camera bump is a step: near zero, then far out within ~1.5 s, then steady.
  private watchCamera(t: number, m: number) {
    if (m < 1) { this.lowAt = t; this.highSince = 0; this.highSamples = []; return; }
    if (m < 2.2) { this.highSince = 0; this.highSamples = []; return; }
    if (!this.highSince) {
      if (t - this.lowAt > 1500) return; // gradual drift out: not a step
      this.highSince = t;
    }
    this.highSamples.push(m);
    if (this.highSamples.length > 200) this.highSamples.shift();
    if (t - this.highSince >= 8000) {
      const mean = this.highSamples.reduce((p, q) => p + q, 0) / this.highSamples.length;
      const sd = Math.sqrt(this.highSamples.reduce((p, q) => p + (q - mean) ** 2, 0) / this.highSamples.length);
      if (sd < 0.35 * Math.max(1, mean / 2.2)) this.cameraMoved = true;
    }
  }

  reset() { this.state = 'absent'; this.smooth = null; this.cameraMoved = false; this.lastT = 0; this.lowAt = 0; this.highSince = 0; this.highSamples = []; }
}
