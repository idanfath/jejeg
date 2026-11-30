import type { PostureState } from '../types';
import { keys, load, remove, save } from '../platform/storage';

/** One day of history. `tl` has one char per minute of the day: '.' off, 'u' upright, 's' slouch/lean, 'a' away. */
export interface DayStats {
  date: string;
  upSec: number; outSec: number; awaySec: number;
  blinks: number; blinkValidSec: number;
  breaks: number;
  tl: string;
}

export const dayKey = (d = new Date()) => `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
const emptyDay = (date: string): DayStats => ({ date, upSec: 0, outSec: 0, awaySec: 0, blinks: 0, blinkValidSec: 0, breaks: 0, tl: '.'.repeat(1440) });

export function loadDay(date: string): DayStats { return { ...emptyDay(date), ...load<Partial<DayStats>>('day.' + date, {}) }; }

export class DayRecorder {
  day: DayStats;
  private minute = -1;
  private m = { u: 0, s: 0, a: 0 };
  private dirty = 0;
  private changed = false;
  constructor(now = new Date()) { this.day = loadDay(dayKey(now)); }

  add(now: Date, state: PostureState, dtSec: number, blinks: number, blinkValidSec: number) {
    if (dayKey(now) !== this.day.date) { this.flush(); this.day = loadDay(dayKey(now)); this.minute = -1; }
    const d = this.day;
    if (state === 'upright') d.upSec += dtSec; else if (state === 'absent') d.awaySec += dtSec; else d.outSec += dtSec;
    d.blinks += blinks; d.blinkValidSec += blinkValidSec;
    this.changed = true;
    const min = now.getHours() * 60 + now.getMinutes();
    if (min !== this.minute) { this.minute = min; this.m = { u: 0, s: 0, a: 0 }; }
    this.m[state === 'upright' ? 'u' : state === 'absent' ? 'a' : 's'] += dtSec;
    const code = this.m.s >= 20 ? 's' : this.m.u >= this.m.a ? 'u' : 'a';
    d.tl = d.tl.slice(0, min) + code + d.tl.slice(min + 1);
    if (++this.dirty >= 10) this.flush();
  }
  addBreak() { this.day.breaks++; this.changed = true; this.flush(); }
  /** Only writes after something was recorded, so an idle tab never overwrites stored history. */
  flush() { this.dirty = 0; if (!this.changed) return; this.changed = false; save('day.' + this.day.date, this.day); pruneDays(); }
}

export function lastDays(n: number, now = new Date()): DayStats[] {
  const out: DayStats[] = [];
  for (let i = n - 1; i >= 0; i--) { const d = new Date(now); d.setDate(d.getDate() - i); out.push(loadDay(dayKey(d))); }
  return out;
}

function pruneDays(keep = 30) {
  const days = keys('day.').sort();
  for (const k of days.slice(0, Math.max(0, days.length - keep))) remove(k);
}
