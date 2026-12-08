// Optional sync, wired to the app: who is signed in, when to push and pull, the first-login question, status.
// Without Supabase env, init() resolves with no client: `available` stays false and every method is a no-op.
import { load, loadSettings, save } from '../engine/platform/storage';
import { clearRemote, dayKey, localTotals, replaceRemote } from '../engine/logic/stats';
import { createSyncClient, envFromVite } from './client';
import { getDeviceId } from './device';
import { pullRemote, pushDays } from './remote';
import { isEmptyDay, rowFromDay } from './rows';
import type { DayTotals, SyncClient, SyncSnapshot, SyncUser } from './types';

const store = { load, save };
const mergeKey = (uid: string) => `sync.merge.${uid}`;   // 'yes' | 'no': first-login answer, per device + user
const pushedKey = (uid: string) => `sync.pushed.${uid}`; // date -> signature of the totals last pushed
/** What the DB holds for a day (rounded ints), so a re-push happens only when a stored number changes. */
const sig = (d: DayTotals) => { const r = rowFromDay(d, ''); return [r.up_sec, r.out_sec, r.away_sec, r.blinks, r.blink_valid_sec, r.breaks].join(','); };

export class SyncController {
  private client: SyncClient | null = null;
  private snap: SyncSnapshot = { available: false, user: null, status: { kind: 'idle' }, askMerge: false, linkSentTo: null };
  private listeners = new Set<() => void>();
  private ready: Promise<void> | null = null;
  private seenUser = false;
  private running: Promise<void> | null = null;

  subscribe = (fn: () => void) => { this.listeners.add(fn); return () => { this.listeners.delete(fn); }; };
  getSnapshot = () => this.snap;
  private set(p: Partial<SyncSnapshot>) { this.snap = { ...this.snap, ...p }; this.listeners.forEach((f) => f()); }

  /** Idempotent. Restores the session (and finishes an OAuth / magic-link return) and pulls when auto-sync is on. */
  init(make: () => Promise<SyncClient | null> = () => createSyncClient(envFromVite())) {
    return (this.ready ??= this.start(make));
  }

  private async start(make: () => Promise<SyncClient | null>) {
    const c = await make().catch(() => null);
    if (!c) return;
    this.client = c;
    this.set({ available: true });
    c.onAuthChange((u) => this.onUser(u));
    this.onUser(await c.getUser().catch(() => null));
  }

  private onUser(u: SyncUser | null) {
    if (this.seenUser && (u?.id ?? null) === (this.snap.user?.id ?? null)) return; // repeated event for the same session
    this.seenUser = true;
    this.set({ user: u, askMerge: false, status: { kind: 'idle' }, ...(u ? { linkSentTo: null } : {}) });
    if (!u) return;
    if (load<string | null>(mergeKey(u.id), null) === null) {
      // Nothing recorded here yet: nothing to ask about, later days simply sync.
      if (localTotals().some((d) => !isEmptyDay(d))) this.set({ askMerge: true });
      else save(mergeKey(u.id), 'yes');
    }
    if (loadSettings().autoSync) void this.syncNow();
  }

  /** First login on this device: yes uploads the stored days (up to 30), no keeps them on this device only. */
  answerMerge(upload: boolean) {
    const u = this.snap.user;
    if (!u) return;
    save(mergeKey(u.id), upload ? 'yes' : 'no');
    // "No": count what is stored now as already sent. Days that change from here on (today included) still sync.
    if (!upload) save(pushedKey(u.id), Object.fromEntries(localTotals().map((d) => [d.date, sig(d)])));
    this.set({ askMerge: false });
    if (loadSettings().autoSync) void this.syncNow();
  }

  /** Push this device's changed days, then refresh the other devices' totals. */
  syncNow() { return this.run(true); }

  /** End of a session (stop, leaving setup, page hidden): push only, best effort. */
  pushSoon() { if (loadSettings().autoSync) void this.run(false); }

  private run(pull: boolean): Promise<void> {
    const c = this.client, u = this.snap.user;
    if (!c || !u) return Promise.resolve();
    // One at a time; a request made meanwhile runs after it, so a day flushed mid-sync is still pushed.
    if (this.running) return this.running.then(() => this.run(pull));
    this.running = (async () => {
      this.set({ status: { kind: 'syncing' } });
      try {
        const device = getDeviceId(store);
        await this.push(c, u, device);
        if (pull) {
          const since = new Date(); since.setDate(since.getDate() - 29);
          const remote = await pullRemote(c, device, dayKey(since));
          if (this.snap.user?.id === u.id) replaceRemote(remote); // not if the user signed out meanwhile
        }
        this.set({ status: { kind: 'ok', at: Date.now() } });
      } catch (e) {
        this.set({ status: { kind: 'error', message: e instanceof Error ? e.message : String(e), at: Date.now() } });
      } finally { this.running = null; }
    })();
    return this.running;
  }

  private async push(c: SyncClient, u: SyncUser, device: string) {
    if (load<string | null>(mergeKey(u.id), null) === null) return; // still waiting for the first-login answer
    const pushed = load<Record<string, string>>(pushedKey(u.id), {});
    const local = localTotals();
    const days = local.filter((d) => !isEmptyDay(d) && pushed[d.date] !== sig(d));
    if (!days.length) return;
    await pushDays(c, device, days);
    if (this.snap.user?.id !== u.id) return; // signed out or wiped meanwhile: leave no state behind
    const next: Record<string, string> = {};
    for (const d of local) if (pushed[d.date]) next[d.date] = pushed[d.date]; // drop dates pruned locally
    for (const d of days) next[d.date] = sig(d);
    save(pushedKey(u.id), next);
  }

  // ---- account actions (Settings) ----
  private redirect() { return location.origin + '/app'; }

  async signInGoogle() {
    try { await this.client?.signInWithGoogle(this.redirect()); } catch (e) { this.fail(e); }
  }

  async signInEmail(email: string) {
    try { await this.client?.signInWithEmail(email, this.redirect()); this.set({ linkSentTo: email }); } catch (e) { this.fail(e); }
  }

  /** Keeps this device's history. Other devices' totals are dropped: they belong to the account. */
  async signOut() {
    try { await this.client?.signOut(); } catch { /* the local session is gone either way */ }
    clearRemote();
    this.onUser(null);
  }

  /** Deletes the user's rows in daily_stats (all devices). Local history is untouched. */
  async deleteCloud(): Promise<boolean> {
    const c = this.client;
    if (!c || !this.snap.user) return false;
    try { await c.deleteAllRows(); clearRemote(); this.set({ status: { kind: 'idle' } }); return true; } catch (e) { this.fail(e); return false; }
  }

  /** "Hapus semua data": stop syncing and end the session before local storage (incl. device id) is wiped. */
  reset() {
    const c = this.client;
    this.set({ user: null, askMerge: false, linkSentTo: null, status: { kind: 'idle' } });
    c?.signOut().catch(() => {});
  }

  private fail(e: unknown) { this.set({ status: { kind: 'error', message: e instanceof Error ? e.message : String(e), at: Date.now() } }); }
}

export const sync = new SyncController();
