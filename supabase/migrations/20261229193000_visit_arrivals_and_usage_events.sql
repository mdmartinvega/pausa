-- Pausa: llegadas con UTM/referrer y eventos de uso anónimos.
-- Ejecuta este archivo completo en el SQL Editor de Supabase
-- después de 20261229120000_gesture_contexts_preferences.sql.
--
-- Crea public.visit_arrivals y public.usage_events.
-- Los roles anon y authenticated solo pueden insertar: no hay SELECT, UPDATE ni DELETE.
-- No se guarda IP ni otros datos identificables. El user_id anónimo es opcional.

create table if not exists public.visit_arrivals (
  id uuid primary key default gen_random_uuid(),
  utm_source text,
  utm_medium text,
  utm_campaign text,
  referrer text,
  standalone boolean not null default false,
  user_id uuid references auth.users (id) on delete set null,
  created_at timestamptz not null default now(),
  constraint visit_arrivals_utm_source_len check (
    utm_source is null or char_length(utm_source) between 1 and 80
  ),
  constraint visit_arrivals_utm_medium_len check (
    utm_medium is null or char_length(utm_medium) between 1 and 80
  ),
  constraint visit_arrivals_utm_campaign_len check (
    utm_campaign is null or char_length(utm_campaign) between 1 and 120
  ),
  constraint visit_arrivals_referrer_len check (
    referrer is null or char_length(referrer) between 1 and 253
  ),
  constraint visit_arrivals_has_origin check (
    utm_source is not null or referrer is not null
  )
);

create table if not exists public.usage_events (
  id uuid primary key default gen_random_uuid(),
  event_name text not null,
  props jsonb not null default '{}'::jsonb,
  standalone boolean not null default false,
  user_id uuid references auth.users (id) on delete set null,
  created_at timestamptz not null default now(),
  constraint usage_events_name_len check (char_length(event_name) between 1 and 64),
  constraint usage_events_name_format check (event_name ~ '^[a-z][a-z0-9_]*$'),
  constraint usage_events_props_object check (jsonb_typeof(props) = 'object'),
  constraint usage_events_props_size check (pg_column_size(props) <= 512)
);

create index if not exists visit_arrivals_created_at_utm_source_idx
  on public.visit_arrivals (created_at desc, utm_source);

create index if not exists visit_arrivals_user_id_idx
  on public.visit_arrivals (user_id);

create index if not exists usage_events_created_at_event_name_idx
  on public.usage_events (created_at desc, event_name);

create index if not exists usage_events_user_id_idx
  on public.usage_events (user_id);

alter table public.visit_arrivals enable row level security;
alter table public.usage_events enable row level security;

revoke all on table public.visit_arrivals from anon, authenticated, public;
revoke all on table public.usage_events from anon, authenticated, public;

grant insert on table public.visit_arrivals to anon, authenticated;
grant insert on table public.usage_events to anon, authenticated;

drop policy if exists visit_arrivals_insert_anon on public.visit_arrivals;
create policy visit_arrivals_insert_anon
  on public.visit_arrivals
  for insert
  to anon
  with check (
    user_id is null
    or user_id = (select auth.uid())
  );

drop policy if exists visit_arrivals_insert_authenticated on public.visit_arrivals;
create policy visit_arrivals_insert_authenticated
  on public.visit_arrivals
  for insert
  to authenticated
  with check (
    user_id is null
    or user_id = (select auth.uid())
  );

drop policy if exists usage_events_insert_anon on public.usage_events;
create policy usage_events_insert_anon
  on public.usage_events
  for insert
  to anon
  with check (
    user_id is null
    or user_id = (select auth.uid())
  );

drop policy if exists usage_events_insert_authenticated on public.usage_events;
create policy usage_events_insert_authenticated
  on public.usage_events
  for insert
  to authenticated
  with check (
    user_id is null
    or user_id = (select auth.uid())
  );
