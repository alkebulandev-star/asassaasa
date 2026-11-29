-- Nestling — Supabase schema + Row-Level Security.
-- Paste this whole file into the Supabase dashboard → SQL Editor → Run.
-- Model: one health record per signed-in user (email + password auth). The full
-- on-device state is stored as JSONB. RLS guarantees a user can only ever read/write
-- their OWN row — nobody else, not even other signed-in users.

create table if not exists public.health_records (
  user_id     uuid primary key references auth.users (id) on delete cascade,
  baby_name   text,
  data        jsonb not null default '{}'::jsonb,
  updated_at  timestamptz not null default now()
);

alter table public.health_records enable row level security;

-- A user may only touch the row whose user_id is their own auth uid.
drop policy if exists "own record select" on public.health_records;
create policy "own record select" on public.health_records
  for select using (auth.uid() = user_id);

drop policy if exists "own record insert" on public.health_records;
create policy "own record insert" on public.health_records
  for insert with check (auth.uid() = user_id);

drop policy if exists "own record update" on public.health_records;
create policy "own record update" on public.health_records
  for update using (auth.uid() = user_id) with check (auth.uid() = user_id);

drop policy if exists "own record delete" on public.health_records;
create policy "own record delete" on public.health_records
  for delete using (auth.uid() = user_id);

-- keep updated_at honest
create or replace function public.touch_updated_at() returns trigger
  language plpgsql as $$ begin new.updated_at = now(); return new; end; $$;
drop trigger if exists health_records_touch on public.health_records;
create trigger health_records_touch before update on public.health_records
  for each row execute function public.touch_updated_at();

-- NOTE: in Authentication → Providers → Email, turn OFF "Confirm email" for now
-- so sign-ups work immediately without a verification email.
