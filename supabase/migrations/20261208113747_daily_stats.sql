-- Optional cloud sync: daily totals per user + device + day. Never video, landmarks, or the per-minute timeline.
-- Same statements as the migration applied to the live project (version 20261208113747).
create table public.daily_stats (
  user_id uuid not null default auth.uid() references auth.users(id) on delete cascade,
  device_id text not null check (char_length(device_id) between 8 and 64),
  day date not null,
  up_sec integer not null default 0 check (up_sec >= 0),
  out_sec integer not null default 0 check (out_sec >= 0),
  away_sec integer not null default 0 check (away_sec >= 0),
  blinks integer not null default 0 check (blinks >= 0),
  blink_valid_sec integer not null default 0 check (blink_valid_sec >= 0),
  breaks integer not null default 0 check (breaks >= 0),
  updated_at timestamptz not null default now(),
  primary key (user_id, device_id, day)
);
alter table public.daily_stats enable row level security;
create policy "select own" on public.daily_stats for select to authenticated using (user_id = (select auth.uid()));
create policy "insert own" on public.daily_stats for insert to authenticated with check (user_id = (select auth.uid()));
create policy "update own" on public.daily_stats for update to authenticated using (user_id = (select auth.uid())) with check (user_id = (select auth.uid()));
create policy "delete own" on public.daily_stats for delete to authenticated using (user_id = (select auth.uid()));
revoke all on public.daily_stats from anon;
