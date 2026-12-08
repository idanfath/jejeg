import { beforeEach, describe, expect, it } from 'vitest';
import { SyncController } from './controller';
import { dayKey, lastDays, loadRemote } from '../engine/logic/stats';
import { load, save } from '../engine/platform/storage';
import type { DailyRow, SyncClient, SyncUser } from './types';

// Node has no localStorage. storage.ts lists keys with Object.keys(localStorage), so items live as own properties
// and the methods on the prototype, like the real thing.
class MemStorage {
  [k: string]: unknown;
  getItem(k: string) { return Object.hasOwn(this, k) ? (this[k] as string) : null; }
  setItem(k: string, v: string) { this[k] = String(v); }
  removeItem(k: string) { delete this[k]; }
}

function fakeClient(user: SyncUser | null, rows: (DailyRow & { user_id: string })[] = []) {
  const calls = { upsert: 0, select: 0, del: 0, signOut: 0 };
  let current = user;
  const c: SyncClient & { rows: typeof rows; calls: typeof calls } = {
    rows, calls,
    async getUser() { return current; },
    onAuthChange() { return () => {}; },
    async signInWithGoogle() {},
    async signInWithEmail() {},
    async signOut() { calls.signOut++; current = null; },
    async upsertRows(rs) {
      calls.upsert++;
      for (const r of rs) {
        const i = rows.findIndex((x) => x.user_id === current!.id && x.device_id === r.device_id && x.day === r.day);
        const row = { ...r, user_id: current!.id };
        if (i >= 0) rows[i] = row; else rows.push(row);
      }
    },
    async selectRows(since) { calls.select++; return rows.filter((r) => r.user_id === current?.id && r.day >= since); },
    async deleteAllRows() { calls.del++; for (let i = rows.length - 1; i >= 0; i--) if (rows[i].user_id === current?.id) rows.splice(i, 1); },
  };
  return c;
}

const today = dayKey();
const yesterday = (() => { const d = new Date(); d.setDate(d.getDate() - 1); return dayKey(d); })();
const day = (date: string, upSec: number) => ({ date, upSec, outSec: 10, awaySec: 0, blinks: 5, blinkValidSec: 30, breaks: 0, tl: '.'.repeat(1440) });
const other = (d: string, up: number): DailyRow & { user_id: string } =>
  ({ user_id: 'u1', device_id: 'other-device-1', day: d, up_sec: up, out_sec: 0, away_sec: 0, blinks: 0, blink_valid_sec: 0, breaks: 1 });
const U = { id: 'u1', email: 'a@b.c' };

beforeEach(() => {
  (globalThis as unknown as { localStorage: MemStorage }).localStorage = new MemStorage();
});

describe('SyncController', () => {
  it('without a client: unavailable and every action is a no-op', async () => {
    const s = new SyncController();
    await s.init(async () => null);
    expect(s.getSnapshot().available).toBe(false);
    await s.syncNow();
    s.pushSoon();
    expect(s.getSnapshot().user).toBeNull();
  });

  it('first login with local history asks before uploading; yes uploads, pull caches other devices and history sums them', async () => {
    save('day.' + yesterday, day(yesterday, 100));
    save('day.' + today, day(today, 50.6));
    const c = fakeClient(U, [other(today, 200)]);
    const s = new SyncController();
    await s.init(async () => c);
    expect(s.getSnapshot()).toMatchObject({ available: true, askMerge: true });
    await s.syncNow();
    expect(c.calls.upsert).toBe(0); // nothing pushed while the question is open
    expect(loadRemote(today)).toEqual({ 'other-device-1': expect.objectContaining({ upSec: 200, breaks: 1 }) });

    s.answerMerge(true);
    await s.syncNow();
    const device = load<string>('device', '');
    expect(device.length).toBeGreaterThanOrEqual(8);
    expect(c.rows.filter((r) => r.device_id === device).map((r) => [r.day, r.up_sec]).sort()).toEqual([[today, 51], [yesterday, 100]].sort());
    expect(Object.keys(loadRemote(today)!)).toEqual(['other-device-1']); // own rows never land in the remote cache
    const week = lastDays(7);
    expect(week[6]).toMatchObject({ date: today, upSec: 250.6, breaks: 1 });
    expect(week[5]).toMatchObject({ date: yesterday, upSec: 100 });
    expect(s.getSnapshot().status.kind).toBe('ok');

    // nothing changed: no second upload
    await s.syncNow();
    expect(c.calls.upsert).toBe(1);
  });

  it('"no" skips the stored history; only days that change afterwards are pushed', async () => {
    save('day.' + yesterday, day(yesterday, 100));
    save('day.' + today, day(today, 50));
    const c = fakeClient(U);
    const s = new SyncController();
    await s.init(async () => c);
    s.answerMerge(false);
    await s.syncNow();
    expect(c.rows).toEqual([]);
    save('day.' + today, day(today, 80));
    s.pushSoon();
    await s.syncNow();
    expect(c.rows.map((r) => [r.day, r.up_sec])).toEqual([[today, 80]]);
  });

  it('asks only once per device and account', async () => {
    save('day.' + today, day(today, 50));
    const s1 = new SyncController();
    await s1.init(async () => fakeClient(U));
    s1.answerMerge(true);
    const s2 = new SyncController();
    await s2.init(async () => fakeClient(U));
    expect(s2.getSnapshot().askMerge).toBe(false);
  });

  it('no local history: no question, later days sync', async () => {
    const c = fakeClient(U);
    const s = new SyncController();
    await s.init(async () => c);
    expect(s.getSnapshot().askMerge).toBe(false);
    save('day.' + today, day(today, 30));
    await s.syncNow();
    expect(c.rows).toHaveLength(1);
  });

  it('sign out keeps local history and drops the other devices cache; delete cloud keeps local data', async () => {
    save('day.' + today, day(today, 50));
    const c = fakeClient(U, [other(today, 200)]);
    const s = new SyncController();
    await s.init(async () => c);
    s.answerMerge(true);
    await s.syncNow();
    expect(await s.deleteCloud()).toBe(true);
    expect(c.rows).toEqual([]);
    expect(loadRemote(today)).toBeNull();
    expect(load<{ upSec: number } | null>('day.' + today, null)?.upSec).toBe(50);

    c.rows.push(other(today, 10));
    await s.syncNow();
    expect(loadRemote(today)).not.toBeNull();
    await s.signOut();
    expect(s.getSnapshot().user).toBeNull();
    expect(loadRemote(today)).toBeNull();
    expect(load<{ upSec: number } | null>('day.' + today, null)?.upSec).toBe(50);
  });

  it('reset (wipe) signs out and stops pushing', async () => {
    save('day.' + today, day(today, 50));
    const c = fakeClient(U);
    const s = new SyncController();
    await s.init(async () => c);
    s.answerMerge(false);
    s.reset();
    save('day.' + today, day(today, 90));
    s.pushSoon();
    await s.syncNow();
    expect(c.calls.upsert).toBe(0);
    expect(c.calls.signOut).toBe(1);
  });

  it('a push requested while a sync is running runs after it', async () => {
    const c = fakeClient(U);
    const s = new SyncController();
    await s.init(async () => c);
    await s.syncNow(); // settle the sync that sign-in started
    save('day.' + today, day(today, 30));
    const first = s.syncNow(); // reads today = 30 before its first await
    save('day.' + today, day(today, 70)); // session ends mid-sync: flushed, then pushSoon
    s.pushSoon();
    await first;
    for (let i = 0; i < 5; i++) await new Promise((r) => setTimeout(r, 0)); // let the queued push run
    expect(c.rows.map((r) => r.up_sec)).toEqual([70]);
  });

  it('push failure shows an error and is retried on the next sync', async () => {
    save('day.' + today, day(today, 50));
    const c = fakeClient(U);
    const real = c.upsertRows;
    c.upsertRows = async () => { throw new Error('offline'); };
    const s = new SyncController();
    await s.init(async () => c);
    s.answerMerge(true);
    await s.syncNow();
    expect(s.getSnapshot().status).toMatchObject({ kind: 'error', message: 'offline' });
    c.upsertRows = real;
    await s.syncNow();
    expect(c.rows).toHaveLength(1);
  });
});
