/** Edge-triggered blink counter: score above threshold = closed, back below = one blink. */
export class BlinkCounter {
  private closed = false;
  constructor(public threshold = 0.5) {}
  /** Returns 1 when a blink just completed. */
  update(score: number): number {
    if (!this.closed && score > this.threshold) { this.closed = true; return 0; }
    if (this.closed && score <= this.threshold) { this.closed = false; return 1; }
    return 0;
  }
  reset() { this.closed = false; }
}

/** Blinks per minute over a sliding window, counting only time when blinks were readable. */
export class BlinkRate {
  private buckets = new Map<number, { validMs: number; blinks: number }>();
  constructor(private windowSec = 60, private minValidSec = 20) {}
  add(t: number, validMs: number, blinks: number) {
    const k = Math.floor(t / 1000);
    const b = this.buckets.get(k) ?? { validMs: 0, blinks: 0 };
    b.validMs += validMs; b.blinks += blinks;
    this.buckets.set(k, b);
    this.prune(t);
  }
  /** null = not enough readable time to say anything (show "—", not a false low number). */
  rate(t: number): number | null {
    this.prune(t);
    let ms = 0, n = 0;
    for (const b of this.buckets.values()) { ms += b.validMs; n += b.blinks; }
    if (ms < this.minValidSec * 1000) return null;
    return (n / ms) * 60000;
  }
  private prune(t: number) {
    const min = Math.floor(t / 1000) - this.windowSec;
    for (const k of this.buckets.keys()) if (k < min) this.buckets.delete(k);
  }
  reset() { this.buckets.clear(); }
}
