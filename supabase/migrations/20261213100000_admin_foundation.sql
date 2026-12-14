-- FinSight · Migration 11 · Admin panel foundation
--
-- The admin panel (/admin) is for the product owner only. Who the owner is
-- lives in a server-only env var (FINSIGHT_ADMIN_USER_IDS), never in the
-- database, so nothing here grants anyone admin rights.
--
-- Everything in this migration is reachable only with the server key
-- (service_role): ordinary signed-in users and visitors get no privileges on
-- the table and cannot execute the function. Supabase's default privileges
-- give new public objects to anon/authenticated, so they are revoked
-- explicitly below.
--
-- APPLIED to the hosted project on 14 Dec 2026 (after review, via the Supabase MCP; migration history repaired).

-- ---------------------------------------------------------------------------
-- admin_audit_logs: one row per admin action (including views of a single
-- user's summary). Append-only: no update, no delete, for anyone.
-- `details` holds identifiers and settings names only, never money values.
-- ---------------------------------------------------------------------------
create table public.admin_audit_logs (
  id uuid primary key default gen_random_uuid(),
  actor_id uuid not null,
  action text not null check (action ~ '^[a-z][a-z_.]{2,59}$'),
  target_type text check (target_type is null or target_type ~ '^[a-z][a-z_]{1,39}$'),
  target_id text check (target_id is null or char_length(target_id) <= 100),
  details jsonb not null default '{}'::jsonb check (jsonb_typeof(details) = 'object' and pg_column_size(details) <= 4000),
  created_at timestamptz not null default now()
);

create index admin_audit_logs_created_idx on public.admin_audit_logs (created_at desc);
create index admin_audit_logs_action_idx on public.admin_audit_logs (action, created_at desc);

alter table public.admin_audit_logs enable row level security;
alter table public.admin_audit_logs force row level security;
revoke all on public.admin_audit_logs from public, anon, authenticated;
revoke update, delete, truncate on public.admin_audit_logs from service_role;
grant select, insert on public.admin_audit_logs to service_role;
-- service_role bypasses RLS; there are deliberately no policies, so no other
-- role can see a row even if a grant were added by mistake.

create or replace function private.admin_audit_append_only()
returns trigger
language plpgsql
set search_path = ''
as $$
begin
  raise exception 'Admin audit entries cannot be changed or removed' using errcode = '42501';
end;
$$;
revoke execute on function private.admin_audit_append_only() from public;

create trigger admin_audit_logs_append_only
  before update or delete on public.admin_audit_logs
  for each row execute function private.admin_audit_append_only();

-- ---------------------------------------------------------------------------
-- admin_kpis(): headline counts for /admin. Counts and dates only.
-- "Active" = made at least one change to their records (audit_logs), which
-- is recorded by trigger and holds no values.
-- ---------------------------------------------------------------------------
create or replace function public.admin_kpis()
returns jsonb
language sql
stable
security definer
set search_path = ''
as $$
  select jsonb_build_object(
    'users_total',        (select count(*) from auth.users),
    'signups_7d',         (select count(*) from auth.users where created_at >= now() - interval '7 days'),
    'signups_30d',        (select count(*) from auth.users where created_at >= now() - interval '30 days'),
    'onboarded',          (select count(*) from public.profiles where onboarding_completed_at is not null),
    'active_7d',          (select count(distinct user_id) from public.audit_logs where created_at >= now() - interval '7 days' and user_id is not null),
    'active_30d',         (select count(distinct user_id) from public.audit_logs where created_at >= now() - interval '30 days' and user_id is not null),
    'push_users',         (select count(distinct user_id) from public.push_subscriptions),
    'pin_users',          (select count(distinct user_id) from public.device_pins),
    'ai_enabled_users',   (select count(*) from public.profiles where ai_enabled),
    'generated_at',       now()
  );
$$;

revoke execute on function public.admin_kpis() from public, anon, authenticated;
grant execute on function public.admin_kpis() to service_role;
