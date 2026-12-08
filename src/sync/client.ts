import type { CreateSyncClient, DailyRow, SyncClient, SyncEnv, SyncUser } from './types';

declare global {
  interface ImportMetaEnv {
    readonly VITE_SUPABASE_URL?: string;
    readonly VITE_SUPABASE_ANON_KEY?: string;
  }
}

const ROW_COLS = 'device_id,day,up_sec,out_sec,away_sec,blinks,blink_valid_sec,breaks';

const toUser = (u: { id: string; email?: string | null } | null | undefined): SyncUser | null =>
  u ? { id: u.id, email: u.email ?? null } : null;

export const envFromVite = (): SyncEnv => ({
  url: import.meta.env.VITE_SUPABASE_URL,
  anonKey: import.meta.env.VITE_SUPABASE_ANON_KEY,
});

export const createSyncClient: CreateSyncClient = async (env) => {
  const url = env.url?.trim();
  const anonKey = env.anonKey?.trim();
  if (!url || !anonKey) return null;

  const { createClient } = await import('@supabase/supabase-js');
  const sb = createClient(url, anonKey, {
    auth: {
      persistSession: true,
      autoRefreshToken: true,
      detectSessionInUrl: true,
      storageKey: 'jejeg.auth',
    },
  });

  const requireUid = async (): Promise<string> => {
    const { data, error } = await sb.auth.getSession();
    if (error) throw new Error(error.message);
    const uid = data.session?.user?.id;
    if (!uid) throw new Error('Belum masuk');
    return uid;
  };

  const client: SyncClient = {
    async getUser() {
      const { data, error } = await sb.auth.getSession();
      if (error) throw new Error(error.message);
      return toUser(data.session?.user);
    },

    onAuthChange(cb) {
      const { data } = sb.auth.onAuthStateChange((_event, session) => {
        cb(toUser(session?.user));
      });
      return () => data.subscription.unsubscribe();
    },

    async signInWithGoogle(redirectTo) {
      const { error } = await sb.auth.signInWithOAuth({
        provider: 'google',
        options: { redirectTo },
      });
      if (error) throw new Error(error.message);
    },

    async signInWithEmail(email, redirectTo) {
      const { error } = await sb.auth.signInWithOtp({
        email,
        options: { emailRedirectTo: redirectTo, shouldCreateUser: true },
      });
      if (error) throw new Error(error.message);
    },

    async signOut() {
      const { error } = await sb.auth.signOut({ scope: 'local' });
      if (error) throw new Error(error.message);
    },

    async upsertRows(rows) {
      if (rows.length === 0) return;
      const user_id = await requireUid();
      const updated_at = new Date().toISOString();
      const payload = rows.map((r) => ({ ...r, user_id, updated_at }));
      const { error } = await sb
        .from('daily_stats')
        .upsert(payload, { onConflict: 'user_id,device_id,day' });
      if (error) throw new Error(error.message);
    },

    async selectRows(sinceDay) {
      await requireUid();
      const { data, error } = await sb
        .from('daily_stats')
        .select(ROW_COLS)
        .gte('day', sinceDay);
      if (error) throw new Error(error.message);
      return (data ?? []) as DailyRow[];
    },

    async deleteAllRows() {
      const uid = await requireUid();
      const { error } = await sb
        .from('daily_stats')
        .delete()
        .eq('user_id', uid);
      if (error) throw new Error(error.message);
    },
  };

  return client;
};
