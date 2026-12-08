import { beforeEach, describe, expect, it, vi } from 'vitest';
import type { DailyRow } from './types';

const moduleLoaded = vi.fn();
const mockGetSession = vi.fn();
const mockOnAuthStateChange = vi.fn();
const mockSignInWithOAuth = vi.fn();
const mockSignInWithOtp = vi.fn();
const mockSignOut = vi.fn();
const mockUpsert = vi.fn();
const mockGte = vi.fn();
const mockSelect = vi.fn(() => ({ gte: mockGte }));
const mockEq = vi.fn();
const mockDelete = vi.fn(() => ({ eq: mockEq }));
const mockFrom = vi.fn(() => ({
  upsert: mockUpsert,
  select: mockSelect,
  delete: mockDelete,
}));

const createClientSpy = vi.fn(() => ({
  auth: {
    getSession: mockGetSession,
    onAuthStateChange: mockOnAuthStateChange,
    signInWithOAuth: mockSignInWithOAuth,
    signInWithOtp: mockSignInWithOtp,
    signOut: mockSignOut,
  },
  from: mockFrom,
}));

vi.mock('@supabase/supabase-js', () => {
  moduleLoaded();
  return { createClient: createClientSpy };
});

import { createSyncClient } from './client';

beforeEach(() => {
  vi.clearAllMocks();
});

describe('createSyncClient', () => {
  it('resolves null without importing @supabase/supabase-js when env is missing, empty, or whitespace', async () => {
    expect(await createSyncClient({})).toBeNull();
    expect(await createSyncClient({ url: '', anonKey: '' })).toBeNull();
    expect(await createSyncClient({ url: '   ', anonKey: 'dummy' })).toBeNull();
    expect(await createSyncClient({ url: 'https://example.supabase.co', anonKey: ' \t ' })).toBeNull();

    expect(moduleLoaded).not.toHaveBeenCalled();
    expect(createClientSpy).not.toHaveBeenCalled();
  });

  it('imports @supabase/supabase-js, configures storageKey jejeg.auth, and returns an adapter', async () => {
    const client = await createSyncClient({
      url: 'https://example.supabase.co',
      anonKey: 'dummy',
    });

    expect(client).not.toBeNull();
    expect(moduleLoaded).toHaveBeenCalledTimes(1);
    expect(createClientSpy).toHaveBeenCalledWith('https://example.supabase.co', 'dummy', {
      auth: {
        persistSession: true,
        autoRefreshToken: true,
        detectSessionInUrl: true,
        storageKey: 'jejeg.auth',
      },
    });
  });

  it('maps auth methods and row methods cleanly', async () => {
    const client = (await createSyncClient({
      url: 'https://example.supabase.co',
      anonKey: 'dummy',
    }))!;

    mockGetSession.mockResolvedValueOnce({
      data: { session: { user: { id: 'user-1', email: 'u@example.com' } } },
      error: null,
    });
    expect(await client.getUser()).toEqual({ id: 'user-1', email: 'u@example.com' });

    const unsubscribe = vi.fn();
    mockOnAuthStateChange.mockImplementationOnce((cb: (ev: string, session: unknown) => void) => {
      cb('SIGNED_IN', { user: { id: 'user-2' } });
      cb('SIGNED_OUT', null);
      return { data: { subscription: { unsubscribe } } };
    });
    const seen: unknown[] = [];
    const off = client.onAuthChange((u) => seen.push(u));
    expect(seen).toEqual([{ id: 'user-2', email: null }, null]);
    off();
    expect(unsubscribe).toHaveBeenCalledTimes(1);

    mockSignInWithOAuth.mockResolvedValueOnce({ error: null });
    await client.signInWithGoogle('https://app.test/app');
    expect(mockSignInWithOAuth).toHaveBeenCalledWith({
      provider: 'google',
      options: { redirectTo: 'https://app.test/app' },
    });

    mockSignInWithOtp.mockResolvedValueOnce({ error: null });
    await client.signInWithEmail('a@b.c', 'https://app.test/app');
    expect(mockSignInWithOtp).toHaveBeenCalledWith({
      email: 'a@b.c',
      options: { emailRedirectTo: 'https://app.test/app', shouldCreateUser: true },
    });

    mockSignOut.mockResolvedValueOnce({ error: null });
    await client.signOut();
    expect(mockSignOut).toHaveBeenCalledWith({ scope: 'local' });

    // upsertRows([]) is a no-op
    await client.upsertRows([]);
    expect(mockFrom).not.toHaveBeenCalled();

    // upsertRows rejects when signed out
    const row: DailyRow = {
      device_id: 'dev-12345678',
      day: '2026-12-08',
      up_sec: 100,
      out_sec: 10,
      away_sec: 5,
      blinks: 20,
      blink_valid_sec: 90,
      breaks: 1,
    };
    mockGetSession.mockResolvedValueOnce({ data: { session: null }, error: null });
    await expect(client.upsertRows([row])).rejects.toThrow('Belum masuk');

    // upsertRows sends user_id + updated_at with onConflict
    mockGetSession.mockResolvedValueOnce({
      data: { session: { user: { id: 'user-1', email: 'u@example.com' } } },
      error: null,
    });
    mockUpsert.mockResolvedValueOnce({ error: null });
    await client.upsertRows([row]);
    expect(mockFrom).toHaveBeenCalledWith('daily_stats');
    expect(mockUpsert).toHaveBeenCalledWith(
      [expect.objectContaining({ ...row, user_id: 'user-1', updated_at: expect.any(String) })],
      { onConflict: 'user_id,device_id,day' },
    );

    // selectRows selects exact columns and filters by day >= sinceDay
    mockGetSession.mockResolvedValueOnce({
      data: { session: { user: { id: 'user-1', email: 'u@example.com' } } },
      error: null,
    });
    mockGte.mockResolvedValueOnce({ data: [row], error: null });
    expect(await client.selectRows('2026-12-01')).toEqual([row]);
    expect(mockSelect).toHaveBeenCalledWith(
      'device_id,day,up_sec,out_sec,away_sec,blinks,blink_valid_sec,breaks',
    );
    expect(mockGte).toHaveBeenCalledWith('day', '2026-12-01');

    // deleteAllRows filters by user_id
    mockGetSession.mockResolvedValueOnce({
      data: { session: { user: { id: 'user-1', email: 'u@example.com' } } },
      error: null,
    });
    mockEq.mockResolvedValueOnce({ error: null });
    await client.deleteAllRows();
    expect(mockDelete).toHaveBeenCalledTimes(1);
    expect(mockEq).toHaveBeenCalledWith('user_id', 'user-1');

    // Supabase errors reject with Error(error.message)
    mockGetSession.mockResolvedValueOnce({
      data: { session: { user: { id: 'user-1', email: 'u@example.com' } } },
      error: null,
    });
    mockEq.mockResolvedValueOnce({ error: { message: 'rls denied' } });
    await expect(client.deleteAllRows()).rejects.toThrow('rls denied');
  });
});
