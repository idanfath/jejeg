import type { DayStats } from '../engine/logic/stats';
import type { DayTotals, RowFromDay, SumDays, TotalsFromRow } from './types';

const clampInt = (n: number): number => {
  const v = Number(n);
  return Number.isFinite(v) ? Math.max(0, Math.round(v)) : 0;
};

const toNum = (v: unknown): number => {
  const n = Number(v);
  return Number.isFinite(n) ? (n === 0 ? 0 : n) : 0;
};

export const rowFromDay: RowFromDay = (day, deviceId) => ({
  device_id: deviceId,
  day: day.date,
  up_sec: clampInt(day.upSec),
  out_sec: clampInt(day.outSec),
  away_sec: clampInt(day.awaySec),
  blinks: clampInt(day.blinks),
  blink_valid_sec: clampInt(day.blinkValidSec),
  breaks: clampInt(day.breaks),
});

export const totalsFromRow: TotalsFromRow = (row) => ({
  date: row.day,
  upSec: toNum(row.up_sec),
  outSec: toNum(row.out_sec),
  awaySec: toNum(row.away_sec),
  blinks: toNum(row.blinks),
  blinkValidSec: toNum(row.blink_valid_sec),
  breaks: toNum(row.breaks),
});

export const sumDays: SumDays = (local, remote) => {
  const out: DayStats = { ...local };
  if (!remote) return out;
  for (const r of Object.values(remote)) {
    if (!r) continue;
    out.upSec += r.upSec;
    out.outSec += r.outSec;
    out.awaySec += r.awaySec;
    out.blinks += r.blinks;
    out.blinkValidSec += r.blinkValidSec;
    out.breaks += r.breaks;
  }
  return out;
};

export function isEmptyDay(d: DayTotals): boolean {
  return (
    clampInt(d.upSec) === 0 &&
    clampInt(d.outSec) === 0 &&
    clampInt(d.awaySec) === 0 &&
    clampInt(d.blinks) === 0 &&
    clampInt(d.blinkValidSec) === 0 &&
    clampInt(d.breaks) === 0
  );
}
