import { describe, expect, it } from 'vitest';
import type { DayStats } from '../engine/logic/stats';
import { isEmptyDay, rowFromDay, sumDays, totalsFromRow } from './rows';
import type { DailyRow, DayTotals, RemoteDay } from './types';

describe('rowFromDay', () => {
  it('maps camelCase to snake_case, rounds numbers, and clamps negatives to 0', () => {
    const day: DayTotals = {
      date: '2026-12-08',
      upSec: 120.6,
      outSec: 14.4,
      awaySec: -5.2,
      blinks: 33.5,
      blinkValidSec: Number.NaN,
      breaks: -0.1,
    };
    expect(rowFromDay(day, 'dev-12345678')).toEqual({
      device_id: 'dev-12345678',
      day: '2026-12-08',
      up_sec: 121,
      out_sec: 14,
      away_sec: 0,
      blinks: 34,
      blink_valid_sec: 0,
      breaks: 0,
    });
  });

  it('clamps non-finite numbers to 0 and avoids -0', () => {
    const row = rowFromDay(
      {
        date: '2026-12-08',
        upSec: Number.POSITIVE_INFINITY,
        outSec: Number.NEGATIVE_INFINITY,
        awaySec: -0,
        blinks: 0,
        blinkValidSec: 0,
        breaks: 0,
      },
      'dev-12345678',
    );
    expect(row.up_sec).toBe(0);
    expect(row.out_sec).toBe(0);
    expect(Object.is(row.away_sec, 0)).toBe(true);
  });
});

describe('totalsFromRow', () => {
  it('maps snake_case to camelCase and coerces with Number(), turning non-finite into 0', () => {
    const row = {
      device_id: 'dev-12345678',
      day: '2026-12-07',
      up_sec: '420' as unknown as number,
      out_sec: 15,
      away_sec: 'bad' as unknown as number,
      blinks: Number.NaN,
      blink_valid_sec: Number.POSITIVE_INFINITY,
      breaks: null as unknown as number,
    } satisfies DailyRow;

    expect(totalsFromRow(row)).toEqual({
      date: '2026-12-07',
      upSec: 420,
      outSec: 15,
      awaySec: 0,
      blinks: 0,
      blinkValidSec: 0,
      breaks: 0,
    });
  });
});

describe('isEmptyDay', () => {
  const zero: DayTotals = {
    date: '2026-12-08',
    upSec: 0,
    outSec: 0,
    awaySec: 0,
    blinks: 0,
    blinkValidSec: 0,
    breaks: 0,
  };

  it('returns true when all six numbers are 0 after rounding and clamping', () => {
    expect(isEmptyDay(zero)).toBe(true);
    expect(isEmptyDay({ ...zero, upSec: 0.4, outSec: -3, blinks: 0.49 })).toBe(true);
  });

  it('returns false when any number rounds to >= 1', () => {
    expect(isEmptyDay({ ...zero, upSec: 0.5 })).toBe(false);
    expect(isEmptyDay({ ...zero, breaks: 1 })).toBe(false);
  });
});

describe('sumDays', () => {
  const makeLocal = (): DayStats => ({
    date: '2026-12-08',
    upSec: 100,
    outSec: 20,
    awaySec: 10,
    blinks: 50,
    blinkValidSec: 90,
    breaks: 1,
    tl: 'u'.repeat(1440),
  });

  it('sums two remote devices into local, keeps local date and tl, and does not mutate inputs', () => {
    const local = makeLocal();
    const localCopy = { ...local };
    const remote: RemoteDay = {
      'dev-aaaaaaaa': {
        date: '2026-12-08',
        upSec: 200,
        outSec: 30,
        awaySec: 5,
        blinks: 80,
        blinkValidSec: 180,
        breaks: 2,
      },
      'dev-bbbbbbbb': {
        date: '2026-12-08',
        upSec: 50,
        outSec: 10,
        awaySec: 15,
        blinks: 25,
        blinkValidSec: 40,
        breaks: 1,
      },
    };
    const remoteSnapshot = structuredClone(remote);

    const summed = sumDays(local, remote);

    expect(summed).not.toBe(local);
    expect(summed).toEqual({
      date: '2026-12-08',
      upSec: 350,
      outSec: 60,
      awaySec: 30,
      blinks: 155,
      blinkValidSec: 310,
      breaks: 4,
      tl: local.tl,
    });
    expect(local).toEqual(localCopy);
    expect(remote).toEqual(remoteSnapshot);
  });

  it('returns a copy of local when remote is null or undefined', () => {
    const local = makeLocal();
    const a = sumDays(local, null);
    const b = sumDays(local, undefined);
    expect(a).toEqual(local);
    expect(a).not.toBe(local);
    expect(b).toEqual(local);
    expect(b).not.toBe(local);
  });
});
