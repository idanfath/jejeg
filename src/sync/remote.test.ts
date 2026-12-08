import { describe, expect, it, vi } from 'vitest';
import { pullRemote, pushDays } from './remote';
import type { DailyRow, DayTotals, SyncClient } from './types';

function makeFakeClient(overrides: Partial<SyncClient> = {}) {
  const upsertRows = vi.fn<SyncClient['upsertRows']>(async () => {});
  const selectRows = vi.fn<SyncClient['selectRows']>(async () => []);
  const client: SyncClient = {
    getUser: vi.fn(async () => ({ id: 'u1', email: 'a@b.c' })),
    onAuthChange: vi.fn(() => () => {}),
    signInWithGoogle: vi.fn(async () => {}),
    signInWithEmail: vi.fn(async () => {}),
    signOut: vi.fn(async () => {}),
    upsertRows,
    selectRows,
    deleteAllRows: vi.fn(async () => {}),
    ...overrides,
  };
  return { client, upsertRows, selectRows };
}

const emptyDay = (date: string): DayTotals => ({
  date,
  upSec: 0,
  outSec: 0,
  awaySec: 0,
  blinks: 0,
  blinkValidSec: 0,
  breaks: 0,
});

describe('pushDays', () => {
  it('skips zero days and upserts non-empty days in one call', async () => {
    const { client, upsertRows } = makeFakeClient();
    const count = await pushDays(client, 'dev-own-0001', [
      emptyDay('2026-12-06'),
      { ...emptyDay('2026-12-07'), upSec: 0.4 },
      { ...emptyDay('2026-12-08'), upSec: 120.6, blinks: 20, blinkValidSec: 100, breaks: 1 },
      { ...emptyDay('2026-12-09'), awaySec: 15 },
    ]);

    expect(count).toBe(2);
    expect(upsertRows).toHaveBeenCalledTimes(1);
    expect(upsertRows).toHaveBeenCalledWith([
      {
        device_id: 'dev-own-0001',
        day: '2026-12-08',
        up_sec: 121,
        out_sec: 0,
        away_sec: 0,
        blinks: 20,
        blink_valid_sec: 100,
        breaks: 1,
      },
      {
        device_id: 'dev-own-0001',
        day: '2026-12-09',
        up_sec: 0,
        out_sec: 0,
        away_sec: 15,
        blinks: 0,
        blink_valid_sec: 0,
        breaks: 0,
      },
    ]);
  });

  it('does not call client and resolves 0 when all days are empty', async () => {
    const { client, upsertRows } = makeFakeClient();
    expect(await pushDays(client, 'dev-own-0001', [emptyDay('2026-12-08')])).toBe(0);
    expect(await pushDays(client, 'dev-own-0001', [])).toBe(0);
    expect(upsertRows).not.toHaveBeenCalled();
  });

  it('propagates upsert errors', async () => {
    const { client } = makeFakeClient({
      upsertRows: vi.fn(async () => {
        throw new Error('network down');
      }),
    });
    await expect(
      pushDays(client, 'dev-own-0001', [{ ...emptyDay('2026-12-08'), upSec: 10 }]),
    ).rejects.toThrow('network down');
  });
});

describe('pullRemote', () => {
  it('excludes own device and groups rows by date then device id', async () => {
    const rows: DailyRow[] = [
      { device_id: 'dev-own-0001', day: '2026-12-08', up_sec: 100, out_sec: 5, away_sec: 0, blinks: 10, blink_valid_sec: 80, breaks: 1 },
      { device_id: 'dev-phone-02', day: '2026-12-08', up_sec: 200, out_sec: 10, away_sec: 5, blinks: 30, blink_valid_sec: 190, breaks: 2 },
      { device_id: 'dev-work-003', day: '2026-12-08', up_sec: 50, out_sec: 0, away_sec: 0, blinks: 0, blink_valid_sec: 0, breaks: 0 },
      { device_id: 'dev-phone-02', day: '2026-12-07', up_sec: 300, out_sec: 20, away_sec: 10, blinks: 45, blink_valid_sec: 280, breaks: 3 },
    ];
    const selectRows = vi.fn<SyncClient['selectRows']>(async () => rows);
    const { client } = makeFakeClient({ selectRows });

    const result = await pullRemote(client, 'dev-own-0001', '2026-12-01');

    expect(selectRows).toHaveBeenCalledWith('2026-12-01');
    expect(result).toEqual({
      '2026-12-08': {
        'dev-phone-02': { date: '2026-12-08', upSec: 200, outSec: 10, awaySec: 5, blinks: 30, blinkValidSec: 190, breaks: 2 },
        'dev-work-003': { date: '2026-12-08', upSec: 50, outSec: 0, awaySec: 0, blinks: 0, blinkValidSec: 0, breaks: 0 },
      },
      '2026-12-07': {
        'dev-phone-02': { date: '2026-12-07', upSec: 300, outSec: 20, awaySec: 10, blinks: 45, blinkValidSec: 280, breaks: 3 },
      },
    });
  });

  it('propagates select errors', async () => {
    const { client } = makeFakeClient({
      selectRows: vi.fn(async () => {
        throw new Error('Belum masuk');
      }),
    });
    await expect(pullRemote(client, 'dev-own-0001', '2026-12-01')).rejects.toThrow('Belum masuk');
  });
});
