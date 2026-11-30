import type { Mode } from '../types';

export interface Tick {
  t: number;          // ms
  hidden: boolean;
  workerFps: number;  // frames the worker actually processed last second
  mainHz: number;     // main-thread loop rate (A mode only)
  frozen?: boolean;   // Page Lifecycle 'freeze' seen
}

export interface Transition { from: Mode; to: Mode; reason: string }

export const FPS_FLOOR = 8;   // blink detection is reliable at >= 8 fps (Fase 0)

/**
 * B (worker @10fps) -> B+audio (near-silent tone keeps the tab "audible", exempt from throttling)
 * -> A+audio (main-thread loop; blinks degraded) -> paused (one notification). Visible again -> B.
 */
export class FallbackMachine {
  mode: Mode = 'B';
  private since = 0;
  private lowSince: number | null = null;

  step(k: Tick): Transition | null {
    if (!this.since) this.since = k.t;
    if (!k.hidden) {
      this.lowSince = null;
      return this.mode === 'B' ? null : this.go(k.t, 'B', 'visible');
    }
    switch (this.mode) {
      case 'B':
        if (k.workerFps < FPS_FLOOR) {
          this.lowSince ??= k.t;
          if (k.t - this.lowSince >= 5000) return this.go(k.t, 'B+audio', `hidden, worker ${k.workerFps.toFixed(1)} fps < ${FPS_FLOOR} for 5 s`);
        } else this.lowSince = null;
        return null;
      case 'B+audio':
        if (k.t - this.since >= 10000 && k.workerFps < FPS_FLOOR) return this.go(k.t, 'A+audio', `audio did not help, worker ${k.workerFps.toFixed(1)} fps`);
        return null;
      case 'A+audio':
        if (k.frozen) return this.go(k.t, 'paused', 'page frozen');
        if (k.t - this.since < 3000) return null; // let the loop spin up
        if (k.mainHz < 2) {
          this.lowSince ??= k.t;
          if (k.t - this.lowSince >= 5000) return this.go(k.t, 'paused', `main loop ${k.mainHz.toFixed(1)} Hz < 2`);
        } else this.lowSince = null;
        return null;
      case 'paused':
        return null;
    }
  }

  private go(t: number, to: Mode, reason: string): Transition {
    const tr = { from: this.mode, to, reason };
    this.mode = to; this.since = t; this.lowSince = null;
    return tr;
  }
}
