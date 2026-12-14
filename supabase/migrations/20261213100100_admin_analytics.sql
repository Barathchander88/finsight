-- FinSight · Migration 12 · Admin read functions (users and usage analytics)
--
-- Every function returns counts, dates and account status only. None returns
-- an amount, balance, account or category name, description, note, AI message
-- or push key. They run with the definer's rights so they can read
-- auth.users, and only the server key (service_role) may execute them.
--
-- Days are bucketed in Asia/Kolkata, the timezone FinSight serves.
--
-- APPLIED to the hosted project on 14 Dec 2026 (after review, via the Supabase MCP; migration history repaired).

-- ---------------------------------------------------------------------------
-- Users list (paged, optional email search)
-- ---------------------------------------------------------------------------
create or replace function public.admin_user_list(p_limit integer default 25, p_offset integer default 0, p_search text default null)
returns table (
  user_id uuid,
  email text,
  created_at timestamptz,
  last_sign_in_at timestamptz,
  email_confirmed boolean,
  banned boolean,
  onboarding_step smallint,
  onboarded boolean,
  transactions bigint,
  last_active_at timestamptz,
  total_count bigint
)
language sql
stable
security definer
set search_path = ''
as $$
  with filtered as (
    select u.id, u.email, u.created_at, u.last_sign_in_at, u.email_confirmed_at, u.banned_until
      from auth.users u
     where p_search is null
        or btrim(p_search) = ''
        or position(lower(btrim(p_search)) in lower(coalesce(u.email, ''))) > 0
  )
  select
    f.id,
    f.email,
    f.created_at,
    f.last_sign_in_at,
    f.email_confirmed_at is not null,
    coalesce(f.banned_until > now(), false),
    p.onboarding_step,
    p.onboarding_completed_at is not null,
    (select count(*) from public.transactions t where t.user_id = f.id and t.deleted_at is null),
    (select max(a.created_at) from public.audit_logs a where a.user_id = f.id),
    count(*) over ()
  from filtered f
  left join public.profiles p on p.user_id = f.id
  order by f.created_at desc, f.id
  limit least(greatest(coalesce(p_limit, 25), 1), 100)
  offset greatest(coalesce(p_offset, 0), 0);
$$;

-- ---------------------------------------------------------------------------
-- One user's summary: status plus how many records they keep in each area.
-- ---------------------------------------------------------------------------
create or replace function public.admin_user_summary(p_user uuid)
returns jsonb
language sql
stable
security definer
set search_path = ''
as $$
  select case when u.id is null then null else jsonb_build_object(
    'user_id', u.id,
    'email', u.email,
    'full_name', p.full_name,
    'created_at', u.created_at,
    'last_sign_in_at', u.last_sign_in_at,
    'email_confirmed', u.email_confirmed_at is not null,
    'banned_until', case when u.banned_until > now() then u.banned_until end,
    'onboarding_step', p.onboarding_step,
    'onboarded_at', p.onboarding_completed_at,
    'ai_enabled', coalesce(p.ai_enabled, false),
    'last_active_at', (select max(a.created_at) from public.audit_logs a where a.user_id = u.id),
    'devices', jsonb_build_object(
      'push', (select count(*) from public.push_subscriptions s where s.user_id = u.id),
      'pin',  (select count(*) from public.device_pins d where d.user_id = u.id)
    ),
    'records', jsonb_build_object(
      'accounts',         (select count(*) from public.financial_accounts r where r.user_id = u.id),
      'transactions',     (select count(*) from public.transactions r where r.user_id = u.id and r.deleted_at is null),
      'income_sources',   (select count(*) from public.income_sources r where r.user_id = u.id),
      'recurring',        (select count(*) from public.recurring_rules r where r.user_id = u.id),
      'budgets',          (select count(*) from public.budgets r where r.user_id = u.id),
      'goals',            (select count(*) from public.savings_goals r where r.user_id = u.id),
      'debts',            (select count(*) from public.liabilities r where r.user_id = u.id),
      'investments',      (select count(*) from public.investment_holdings r where r.user_id = u.id),
      'imports',          (select count(*) from public.import_batches r where r.user_id = u.id),
      'ai_conversations', (select count(*) from public.ai_conversations r where r.user_id = u.id),
      'notifications',    (select count(*) from public.notifications r where r.user_id = u.id)
    )
  ) end
  from (select p_user as id) q
  left join auth.users u on u.id = q.id
  left join public.profiles p on p.user_id = q.id;
$$;

-- ---------------------------------------------------------------------------
-- Day-by-day series for the last p_days days (1–365), Asia/Kolkata days.
-- ---------------------------------------------------------------------------
create or replace function public.admin_daily_series(p_days integer default 30)
returns table (day date, signups bigint, active_users bigint, transactions_added bigint, ai_questions bigint)
language sql
stable
security definer
set search_path = ''
as $$
  with bounds as (
    select least(greatest(coalesce(p_days, 30), 1), 365) as n,
           (now() at time zone 'Asia/Kolkata')::date as today
  ),
  days as (
    select (b.today - g)::date as day
      from bounds b, generate_series(0, (select n - 1 from bounds)) as g
  ),
  since as (select (min(day)::timestamp at time zone 'Asia/Kolkata') as t from days)
  select
    d.day,
    coalesce(s.n, 0),
    coalesce(a.n, 0),
    coalesce(t.n, 0),
    coalesce(m.n, 0)
  from days d
  left join (
    select (created_at at time zone 'Asia/Kolkata')::date as day, count(*) as n
      from auth.users, since where created_at >= since.t group by 1
  ) s on s.day = d.day
  left join (
    select (created_at at time zone 'Asia/Kolkata')::date as day, count(distinct user_id) as n
      from public.audit_logs, since where created_at >= since.t and user_id is not null group by 1
  ) a on a.day = d.day
  left join (
    select (created_at at time zone 'Asia/Kolkata')::date as day, count(*) as n
      from public.transactions, since where created_at >= since.t group by 1
  ) t on t.day = d.day
  left join (
    select (created_at at time zone 'Asia/Kolkata')::date as day, count(*) as n
      from public.ai_messages, since where created_at >= since.t and role = 'user' group by 1
  ) m on m.day = d.day
  order by d.day;
$$;

-- ---------------------------------------------------------------------------
-- How many users use each area (at least one live record).
-- ---------------------------------------------------------------------------
create or replace function public.admin_feature_adoption()
returns table (feature text, users bigint)
language sql
stable
security definer
set search_path = ''
as $$
  select * from (values
    ('accounts',     (select count(distinct user_id) from public.financial_accounts)),
    ('transactions', (select count(distinct user_id) from public.transactions where deleted_at is null)),
    ('income',       (select count(distinct user_id) from public.income_sources)),
    ('recurring',    (select count(distinct user_id) from public.recurring_rules)),
    ('budgets',      (select count(distinct user_id) from public.budgets)),
    ('goals',        (select count(distinct user_id) from public.savings_goals)),
    ('debts',        (select count(distinct user_id) from public.liabilities)),
    ('investments',  (select count(distinct user_id) from public.investment_holdings)),
    ('imports',      (select count(distinct user_id) from public.import_batches)),
    ('ai_analyst',   (select count(distinct user_id) from public.ai_conversations)),
    ('push',         (select count(distinct user_id) from public.push_subscriptions)),
    ('app_lock',     (select count(distinct user_id) from public.device_pins))
  ) as v(feature, users);
$$;

-- ---------------------------------------------------------------------------
-- Onboarding: where users are now (step 1–7, or finished = step 0 row).
-- ---------------------------------------------------------------------------
create or replace function public.admin_onboarding_funnel()
returns table (step smallint, users bigint)
language sql
stable
security definer
set search_path = ''
as $$
  select case when onboarding_completed_at is not null then 0::smallint else onboarding_step end as step, count(*)
    from public.profiles
   group by 1
   order by 1;
$$;

-- ---------------------------------------------------------------------------
-- Notifications created in the last p_days days, by kind, and how many read.
-- ---------------------------------------------------------------------------
create or replace function public.admin_notification_stats(p_days integer default 30)
returns table (kind text, created bigint, read bigint)
language sql
stable
security definer
set search_path = ''
as $$
  select kind, count(*), count(read_at)
    from public.notifications
   where created_at >= now() - make_interval(days => least(greatest(coalesce(p_days, 30), 1), 365))
   group by kind
   order by count(*) desc, kind;
$$;

do $$
declare
  f text;
begin
  foreach f in array array[
    'public.admin_user_list(integer, integer, text)',
    'public.admin_user_summary(uuid)',
    'public.admin_daily_series(integer)',
    'public.admin_feature_adoption()',
    'public.admin_onboarding_funnel()',
    'public.admin_notification_stats(integer)'
  ] loop
    execute format('revoke execute on function %s from public, anon, authenticated', f);
    execute format('grant execute on function %s to service_role', f);
  end loop;
end;
$$;
