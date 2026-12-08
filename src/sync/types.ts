// Optional cloud sync: shared types and function signatures.
//
// Local-first: localStorage stays the source of truth. Without VITE_SUPABASE_URL / VITE_SUPABASE_ANON_KEY the
// client factory returns null, nothing is imported from @supabase/supabase-js, and no request is ever made.
// Only daily totals are synced (never video, landmarks, or the per-minute `tl` timeline).
//
// Every function that talks to the backend takes a `SyncClient`, a narrow adapter over supabase-js, so the
// logic can be unit-tested in Node with a fake.
import type { DayStats } from '../engine/logic/stats';

/** Random id for this browser (crypto.randomUUID), kept in localStorage as `jejeg.device`. 8..64 chars (DB check). */
export type DeviceId = string;

/** A day's totals without the timeline: exactly what is synced. `date` is local `YYYY-MM-DD`. */
export type DayTotals = Omit<DayStats, 'tl'>;

/** Other devices' totals for one date, keyed by device id. Stored locally as `jejeg.remote.day.YYYY-MM-DD`. */
export type RemoteDay = Record<DeviceId, DayTotals>;

/**
 * One row of `public.daily_stats` as sent to / read from PostgREST. Integers only (the DB columns are `int >= 0`),
 * so mappers round. `user_id` is filled by the adapter from the session (it also defaults to auth.uid()).
 */
export interface DailyRow {
  device_id: DeviceId;
  day: string; // YYYY-MM-DD
  up_sec: number;
  out_sec: number;
  away_sec: number;
  blinks: number;
  blink_valid_sec: number;
  breaks: number;
}

export interface SyncUser { id: string; email: string | null }

/** Build-time env (import.meta.env). Both must be non-empty for sync to exist. */
export interface SyncEnv { url?: string; anonKey?: string }

/**
 * Narrow adapter over supabase-js. All methods reject with an Error (short message) on failure.
 * Row methods act on the signed-in user's rows only (RLS enforces it too) and reject when signed out.
 */
export interface SyncClient {
  /** Current user from the persisted session (no network call when there is no session). */
  getUser(): Promise<SyncUser | null>;
  /** Fires on sign-in, sign-out and session restore. Returns an unsubscribe function. */
  onAuthChange(cb: (user: SyncUser | null) => void): () => void;
  /** Starts the Google OAuth redirect; the browser comes back to `redirectTo`. */
  signInWithGoogle(redirectTo: string): Promise<void>;
  /** Sends a magic link to `email` that opens `redirectTo`. */
  signInWithEmail(email: string, redirectTo: string): Promise<void>;
  /** Ends the session on this browser only. */
  signOut(): Promise<void>;
  /** Upsert on (user_id, device_id, day); sets updated_at. */
  upsertRows(rows: DailyRow[]): Promise<void>;
  /** All of the user's rows (every device) with day >= sinceDay. */
  selectRows(sinceDay: string): Promise<DailyRow[]>;
  /** Deletes every row of the signed-in user in daily_stats. */
  deleteAllRows(): Promise<void>;
}

/** Minimal key/value store (the shape of storage.ts load/save), injectable for tests. */
export interface KV {
  load<T>(key: string, fallback: T): T;
  save(key: string, value: unknown): void;
}

// ---- function signatures (implemented in src/sync/*.ts) ----

/** client.ts: null when url or anonKey is missing/empty, without importing supabase-js. */
export type CreateSyncClient = (env: SyncEnv) => Promise<SyncClient | null>;

/** device.ts: returns the stored id under key `device`, creating and saving a new one on first use. */
export type GetDeviceId = (store: KV) => DeviceId;

/** rows.ts: DayStats/DayTotals -> row (rounded, non-negative ints). */
export type RowFromDay = (day: DayTotals, deviceId: DeviceId) => DailyRow;
/** rows.ts: row -> totals. */
export type TotalsFromRow = (row: DailyRow) => DayTotals;
/** rows.ts: local day plus other devices' totals for the same date. Numbers summed; `date` and `tl` from local. */
export type SumDays = (local: DayStats, remote: RemoteDay | null | undefined) => DayStats;

/** remote.ts: upserts this device's days (all-zero days skipped). Resolves to the number of rows sent. */
export type PushDays = (client: SyncClient, deviceId: DeviceId, days: DayTotals[]) => Promise<number>;
/** remote.ts: fetches rows since `sinceDay`, drops this device's own rows, groups by date then device. */
export type PullRemote = (client: SyncClient, deviceId: DeviceId, sinceDay: string) => Promise<Record<string, RemoteDay>>;

// ---- state shown in the UI (owned by controller.ts) ----

export type SyncStatus =
  | { kind: 'idle' }
  | { kind: 'syncing' }
  | { kind: 'ok'; at: number }
  | { kind: 'error'; message: string; at: number };

export interface SyncSnapshot {
  /** false when env is missing: the Account UI is not rendered at all. */
  available: boolean;
  user: SyncUser | null;
  status: SyncStatus;
  /** first login on this device with local history: ask whether to upload it */
  askMerge: boolean;
  /** email a magic link was just sent to */
  linkSentTo: string | null;
}
