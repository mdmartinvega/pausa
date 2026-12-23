-- Pausa: esquema inicial para diario y pausas de respiración.
-- Ejecuta este archivo completo en el SQL Editor de Supabase.

create extension if not exists pgcrypto;

create or replace function public.set_updated_at()
returns trigger
language plpgsql
security invoker
set search_path = ''
as $$
begin
  new.updated_at = now();
  return new;
end;
$$;

revoke all on function public.set_updated_at() from public;
grant execute on function public.set_updated_at() to authenticated;

create table if not exists public.journal_entries (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users (id) on delete cascade,
  entry_date date not null,
  gesture_id text,
  category text not null,
  gesture_text text not null,
  feeling text not null,
  note text,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create table if not exists public.breathing_pauses (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users (id) on delete cascade,
  time_hhmm text not null check (time_hhmm ~ '^([01][0-9]|2[0-3]):[0-5][0-9]$'),
  label text not null,
  enabled boolean not null default true,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create index if not exists journal_entries_user_id_entry_date_created_at_idx
  on public.journal_entries (user_id, entry_date desc, created_at desc);

create index if not exists breathing_pauses_user_id_time_hhmm_idx
  on public.breathing_pauses (user_id, time_hhmm asc);

drop trigger if exists journal_entries_set_updated_at on public.journal_entries;
create trigger journal_entries_set_updated_at
before update on public.journal_entries
for each row
execute procedure public.set_updated_at();

drop trigger if exists breathing_pauses_set_updated_at on public.breathing_pauses;
create trigger breathing_pauses_set_updated_at
before update on public.breathing_pauses
for each row
execute procedure public.set_updated_at();

alter table public.journal_entries enable row level security;
alter table public.breathing_pauses enable row level security;

revoke all on table public.journal_entries from anon, authenticated, public;
revoke all on table public.breathing_pauses from anon, authenticated, public;

grant select, insert, update, delete on public.journal_entries, public.breathing_pauses to authenticated;

drop policy if exists journal_entries_select_own on public.journal_entries;
create policy journal_entries_select_own
  on public.journal_entries
  for select
  to authenticated
  using ((select auth.uid()) = user_id);

drop policy if exists journal_entries_insert_own on public.journal_entries;
create policy journal_entries_insert_own
  on public.journal_entries
  for insert
  to authenticated
  with check ((select auth.uid()) = user_id);

drop policy if exists journal_entries_update_own on public.journal_entries;
create policy journal_entries_update_own
  on public.journal_entries
  for update
  to authenticated
  using ((select auth.uid()) = user_id)
  with check ((select auth.uid()) = user_id);

drop policy if exists journal_entries_delete_own on public.journal_entries;
create policy journal_entries_delete_own
  on public.journal_entries
  for delete
  to authenticated
  using ((select auth.uid()) = user_id);

drop policy if exists breathing_pauses_select_own on public.breathing_pauses;
create policy breathing_pauses_select_own
  on public.breathing_pauses
  for select
  to authenticated
  using ((select auth.uid()) = user_id);

drop policy if exists breathing_pauses_insert_own on public.breathing_pauses;
create policy breathing_pauses_insert_own
  on public.breathing_pauses
  for insert
  to authenticated
  with check ((select auth.uid()) = user_id);

drop policy if exists breathing_pauses_update_own on public.breathing_pauses;
create policy breathing_pauses_update_own
  on public.breathing_pauses
  for update
  to authenticated
  using ((select auth.uid()) = user_id)
  with check ((select auth.uid()) = user_id);

drop policy if exists breathing_pauses_delete_own on public.breathing_pauses;
create policy breathing_pauses_delete_own
  on public.breathing_pauses
  for delete
  to authenticated
  using ((select auth.uid()) = user_id);
