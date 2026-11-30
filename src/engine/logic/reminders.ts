import type { PostureState, Settings } from '../types';

export type ReminderKind = 'slouch' | 'lean' | 'blink' | 'twenty';

const SLOUCH_REPEAT = 5 * 60_000, BLINK_COOLDOWN = 10 * 60_000, TWENTY_EVERY = 20 * 60_000, AWAY_RESET = 5 * 60_000;

export class ReminderScheduler {
  private outSince: number | null = null;
  private lastOutFire = 0;
  private lowBlinkSince: number | null = null;
  private lastBlinkFire = -Infinity;
  private screenMs = 0;
  private awaySince: number | null = null;
  private lastT = 0;

  /** Call about once a second while monitoring. Returns reminders to fire now. */
  step(t: number, state: PostureState, blinkRate: number | null, s: Settings): ReminderKind[] {
    const out: ReminderKind[] = [];
    const dt = this.lastT ? Math.min(5000, t - this.lastT) : 0;
    this.lastT = t;

    if (state === 'slouch' || state === 'lean') {
      this.outSince ??= t;
      const long = t - this.outSince >= s.slouchDelaySec * 1000;
      if (long && (this.lastOutFire < this.outSince || t - this.lastOutFire >= SLOUCH_REPEAT)) { out.push(state); this.lastOutFire = t; }
    } else this.outSince = null;

    if (s.blinkReminder && blinkRate !== null && blinkRate < s.lowBlinkPerMin) {
      this.lowBlinkSince ??= t;
      if (t - this.lowBlinkSince >= 60_000 && t - this.lastBlinkFire >= BLINK_COOLDOWN) { out.push('blink'); this.lastBlinkFire = t; }
    } else this.lowBlinkSince = null;

    if (state === 'absent') {
      this.awaySince ??= t;
      if (t - this.awaySince >= AWAY_RESET) this.screenMs = 0; // walked away = eyes already rested
    } else {
      this.awaySince = null;
      this.screenMs += dt;
      if (s.twenty && this.screenMs >= TWENTY_EVERY) { out.push('twenty'); this.screenMs = 0; }
    }
    return out;
  }

  /** ms of screen time until the next 20-20-20 break. */
  nextBreakIn() { return Math.max(0, TWENTY_EVERY - this.screenMs); }
  reset() { Object.assign(this, new ReminderScheduler()); }
}
