-- Pausa: contextos del gesto en el diario y preferencias de intereses.
-- Ejecuta este archivo completo en el SQL Editor de Supabase
-- después de 20261223210000_push_subscriptions.sql.
--
-- Añade journal_entries.context (nullable, para no romper entradas antiguas)
-- y public.gesture_preferences, con RLS estricto por usuario.
-- Los usuarios anónimos de Supabase tienen el rol authenticated.

alter table public.journal_entries
  add column if not exists context text;

create table if not exists public.gesture_preferences (
  user_id uuid primary key references auth.users (id) on delete cascade,
  contexts text[] not null default '{}',
  decided boolean not null default false,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  constraint gesture_preferences_contexts_known check (
    contexts <@ array[
      'ninos',
      'mayores',
      'trabajo',
      'libros',
      'hobbies',
      'pareja',
      'amigos',
      'familia',
      'vecinos',
      'naturaleza',
      'yo'
    ]::text[]
  )
);

drop trigger if exists gesture_preferences_set_updated_at on public.gesture_preferences;
create trigger gesture_preferences_set_updated_at
before update on public.gesture_preferences
for each row
execute procedure public.set_updated_at();

alter table public.gesture_preferences enable row level security;

revoke all on table public.gesture_preferences from anon, authenticated, public;
grant select, insert, update, delete on public.gesture_preferences to authenticated;

drop policy if exists gesture_preferences_select_own on public.gesture_preferences;
create policy gesture_preferences_select_own
  on public.gesture_preferences
  for select
  to authenticated
  using ((select auth.uid()) = user_id);

drop policy if exists gesture_preferences_insert_own on public.gesture_preferences;
create policy gesture_preferences_insert_own
  on public.gesture_preferences
  for insert
  to authenticated
  with check ((select auth.uid()) = user_id);

drop policy if exists gesture_preferences_update_own on public.gesture_preferences;
create policy gesture_preferences_update_own
  on public.gesture_preferences
  for update
  to authenticated
  using ((select auth.uid()) = user_id)
  with check ((select auth.uid()) = user_id);

drop policy if exists gesture_preferences_delete_own on public.gesture_preferences;
create policy gesture_preferences_delete_own
  on public.gesture_preferences
  for delete
  to authenticated
  using ((select auth.uid()) = user_id);
