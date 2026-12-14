-- FinSight · Migration 13 · System health: scheduled-job runs and error counts
--
-- cron_runs: the two scheduled notifier runs (09:00 and 19:00 IST) write one
-- row each, with totals only (no user ids, no names).
-- app_errors: server error counts per day, route pattern and error name, the
-- same personal-data-free fields instrumentation.ts already logs.
-- Both are reachable only with the server key (service_role).
--
-- APPLIED to the hosted project on 14 Dec 2026 (after review, via the Supabase MCP; migration history repaired).

create table public.cron_runs (
  id uuid primary key default gen_random_uuid(),
  job text not null check (job ~ '^[a-z][a-z0-9_.-]{1,59}$'),
  started_at timestamptz not null default now(),
  finished_at timestamptz,
  ok boolean,
  users integer not null default 0 check (users >= 0),
  alerts integer not null default 0 check (alerts >= 0),
  pushes integer not null default 0 check (pushes >= 0),
  devices_removed integer not null default 0 check (devices_removed >= 0),
  failures integer not null default 0 check (failures >= 0),
  error_code text check (error_code is null or char_length(error_code) <= 60)
);
create index cron_runs_started_idx on public.cron_runs (started_at desc);

create table public.app_errors (
  day date not null,
  route text not null check (char_length(route) between 1 and 200),
  name text not null check (char_length(name) between 1 and 100),
  occurrences integer not null default 1 check (occurrences > 0),
  last_digest text check (last_digest is null or char_length(last_digest) <= 100),
  last_seen_at timestamptz not null default now(),
  primary key (day, route, name)
);

do $$
declare
  t text;
begin
  foreach t in array array['cron_runs', 'app_errors'] loop
    execute format('alter table public.%I enable row level security', t);
    execute format('alter table public.%I force row level security', t);
    execute format('revoke all on public.%I from public, anon, authenticated', t);
  end loop;
end;
$$;
grant select, insert, update on public.cron_runs to service_role;
grant select on public.app_errors to service_role;

-- Count one server error. Called (best effort) from instrumentation.ts.
create or replace function public.admin_record_error(p_route text, p_name text, p_digest text default null)
returns void
language sql
security definer
set search_path = ''
as $$
  insert into public.app_errors as e (day, route, name, last_digest)
  values (
    (now() at time zone 'Asia/Kolkata')::date,
    left(coalesce(nullif(btrim(p_route), ''), 'unknown'), 200),
    left(coalesce(nullif(btrim(p_name), ''), 'Error'), 100),
    left(p_digest, 100)
  )
  on conflict (day, route, name) do update
    set occurrences = e.occurrences + 1,
        last_digest = coalesce(excluded.last_digest, e.last_digest),
        last_seen_at = now();
$$;

-- The newest applied migration version (Supabase's own history table), or
-- null where that table does not exist.
create or replace function public.admin_migration_version()
returns text
language plpgsql
stable
security definer
set search_path = ''
as $$
declare
  v text;
begin
  if to_regclass('supabase_migrations.schema_migrations') is null then
    return null;
  end if;
  execute 'select max(version) from supabase_migrations.schema_migrations' into v;
  return v;
end;
$$;

do $$
declare
  f text;
begin
  foreach f in array array[
    'public.admin_record_error(text, text, text)',
    'public.admin_migration_version()'
  ] loop
    execute format('revoke execute on function %s from public, anon, authenticated', f);
    execute format('grant execute on function %s to service_role', f);
  end loop;
end;
$$;
