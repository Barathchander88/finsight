-- FinSight · Migration 3 · Row Level Security, API grants and audit trail
-- Deny by default: anon gets nothing; authenticated users reach only rows whose
-- user_id is their own. See docs/SECURITY.md.

-- ---------------------------------------------------------------------------
-- Table privileges (whether the Data API can reach a table at all)
-- ---------------------------------------------------------------------------
revoke all on all tables in schema public from anon, authenticated;

do $$
declare
  t text;
begin
  -- Full create/read/update/delete for the owner.
  foreach t in array array[
    'financial_accounts', 'categories', 'import_batches', 'income_sources', 'recurring_rules',
    'recurring_occurrences', 'budgets', 'savings_goals', 'goal_contributions', 'liabilities',
    'investment_holdings', 'ai_conversations', 'ai_messages'
  ] loop
    execute format('grant select, insert, update, delete on public.%I to authenticated', t);
  end loop;
end;
$$;

-- Ledger rows are soft-deleted (deleted_at) so history and the audit trail survive.
grant select, insert, update on public.transactions to authenticated;
grant select on public.monthly_snapshots to authenticated;
grant select on public.audit_logs to authenticated;
grant insert (user_id, entity_type, entity_id, action) on public.audit_logs to authenticated;
grant select, delete on public.notifications to authenticated;
grant update (read_at) on public.notifications to authenticated;

-- Profiles: users may change their preferences but not who they are.
grant select on public.profiles to authenticated;
grant update (
  full_name, default_currency, timezone, fiscal_year_start_month, date_format, number_format,
  default_period, theme, ai_enabled, ai_provider, ai_data_consent_at, ai_retention,
  notification_prefs, onboarding_step, onboarding_completed_at
) on public.profiles to authenticated;

-- ---------------------------------------------------------------------------
-- Row Level Security
-- ---------------------------------------------------------------------------
do $$
declare
  t text;
begin
  foreach t in array array[
    'profiles', 'financial_accounts', 'categories', 'import_batches', 'transactions', 'income_sources',
    'recurring_rules', 'recurring_occurrences', 'budgets', 'savings_goals', 'goal_contributions',
    'liabilities', 'investment_holdings', 'monthly_snapshots', 'ai_conversations', 'ai_messages',
    'notifications', 'audit_logs'
  ] loop
    execute format('alter table public.%I enable row level security', t);
    execute format('alter table public.%I force row level security', t);
  end loop;
end;
$$;

-- Owner policies. `(select auth.uid())` is evaluated once per statement, not per row.
do $$
declare
  t text;
begin
  foreach t in array array[
    'financial_accounts', 'categories', 'import_batches', 'transactions', 'income_sources',
    'recurring_rules', 'recurring_occurrences', 'budgets', 'savings_goals', 'goal_contributions',
    'liabilities', 'investment_holdings', 'ai_conversations', 'ai_messages'
  ] loop
    execute format(
      'create policy %I on public.%I for select to authenticated using ((select auth.uid()) = user_id)',
      t || '_select_own', t);
    execute format(
      'create policy %I on public.%I for insert to authenticated with check ((select auth.uid()) = user_id)',
      t || '_insert_own', t);
    execute format(
      'create policy %I on public.%I for update to authenticated using ((select auth.uid()) = user_id) with check ((select auth.uid()) = user_id)',
      t || '_update_own', t);
    execute format(
      'create policy %I on public.%I for delete to authenticated using ((select auth.uid()) = user_id)',
      t || '_delete_own', t);
  end loop;
end;
$$;

create policy profiles_select_own on public.profiles
  for select to authenticated using ((select auth.uid()) = user_id);
create policy profiles_update_own on public.profiles
  for update to authenticated
  using ((select auth.uid()) = user_id)
  with check ((select auth.uid()) = user_id);

create policy monthly_snapshots_select_own on public.monthly_snapshots
  for select to authenticated using ((select auth.uid()) = user_id);

create policy notifications_select_own on public.notifications
  for select to authenticated using ((select auth.uid()) = user_id);
create policy notifications_update_own on public.notifications
  for update to authenticated
  using ((select auth.uid()) = user_id)
  with check ((select auth.uid()) = user_id);
create policy notifications_delete_own on public.notifications
  for delete to authenticated using ((select auth.uid()) = user_id);

create policy audit_logs_select_own on public.audit_logs
  for select to authenticated using ((select auth.uid()) = user_id);
-- Clients may only record their own data exports; everything else is written by triggers.
create policy audit_logs_insert_export on public.audit_logs
  for insert to authenticated
  with check ((select auth.uid()) = user_id and action = 'export');

-- ---------------------------------------------------------------------------
-- Audit trail: every change to financial records leaves a row naming the
-- changed columns (never the values).
-- ---------------------------------------------------------------------------
create or replace function private.audit_change()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
declare
  row_new jsonb := case when tg_op <> 'DELETE' then to_jsonb(new) end;
  row_old jsonb := case when tg_op <> 'INSERT' then to_jsonb(old) end;
  fields text[] := '{}';
  act text;
begin
  -- When a whole account is being deleted, rows cascade away after the auth user
  -- is gone; there is no one left to attribute an audit row to.
  if tg_op = 'DELETE' and not exists (select 1 from auth.users u where u.id = old.user_id) then
    return old;
  end if;

  if tg_op = 'INSERT' then
    act := 'create';
  elsif tg_op = 'DELETE' then
    act := 'delete';
  else
    select coalesce(array_agg(n.key order by n.key), '{}')
      into fields
      from jsonb_each(row_new) as n
     where n.key not in ('updated_at')
       and n.value is distinct from row_old -> n.key;

    if array_length(fields, 1) is null then
      return new; -- nothing actually changed
    end if;

    act := case
      when 'deleted_at' = any (fields) and (row_new ->> 'deleted_at') is not null then 'delete'
      when tg_table_name = 'financial_accounts' and 'opening_balance_minor' = any (fields) then 'adjust'
      else 'update'
    end;
  end if;

  insert into public.audit_logs (user_id, entity_type, entity_id, action, changed_fields)
  values (
    coalesce((row_new ->> 'user_id')::uuid, (row_old ->> 'user_id')::uuid),
    tg_table_name,
    coalesce((row_new ->> 'id')::uuid, (row_old ->> 'id')::uuid),
    act,
    fields
  );

  return coalesce(new, old);
end;
$$;

revoke execute on function private.audit_change() from public;

do $$
declare
  t text;
begin
  foreach t in array array[
    'financial_accounts', 'transactions', 'income_sources', 'recurring_rules', 'budgets',
    'savings_goals', 'goal_contributions', 'liabilities', 'investment_holdings'
  ] loop
    execute format(
      'create trigger %I after insert or update or delete on public.%I for each row execute function private.audit_change()',
      t || '_audit', t
    );
  end loop;
end;
$$;
