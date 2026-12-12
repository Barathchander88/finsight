-- "Wipe my data" (Settings → Your data): start FinSight again from an empty
-- slate without deleting the account.
--
-- public.reset_my_data('RESET') deletes every financial record the CALLER owns,
-- puts the default categories back and restarts onboarding. It keeps the login,
-- the profile's preferences (name, currency, time zone, theme, notification
-- choices), this user's device PINs and push subscriptions, and the activity
-- log, to which it adds one "reset" entry.
--
-- One function call = one transaction: if any step fails, nothing is deleted.
-- SECURITY DEFINER so it can call private.seed_default_categories and tidy the
-- audit log; every statement is limited to auth.uid(), so it can never touch
-- another user's rows. Not callable by signed-out visitors.
--
-- Applied to the hosted project (bkqrspmtvbdwfrovecvr) on 2026-12-12 via the
-- Supabase MCP, with Barath's yes. Row counts unchanged (function only).

create or replace function public.reset_my_data(p_confirm text)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  uid uuid := auth.uid();
begin
  if uid is null then
    raise exception 'Sign in to reset your data' using errcode = '42501';
  end if;
  if p_confirm is distinct from 'RESET' then
    raise exception 'Type RESET to confirm' using errcode = '22023';
  end if;

  -- Children before parents (transactions.account_id has no ON DELETE rule).
  delete from public.ai_messages where user_id = uid;
  delete from public.ai_conversations where user_id = uid;
  delete from public.notifications where user_id = uid;
  delete from public.monthly_snapshots where user_id = uid;
  -- Goals first: their contributions go with them, so the "goal can't go
  -- below zero" rule never sees a half-deleted history.
  delete from public.savings_goals where user_id = uid;
  delete from public.liability_payments where user_id = uid;
  delete from public.income_records where user_id = uid;
  delete from public.recurring_occurrences where user_id = uid;
  delete from public.transactions where user_id = uid;
  delete from public.recurring_rules where user_id = uid;
  delete from public.budgets where user_id = uid;
  delete from public.liabilities where user_id = uid;
  delete from public.investment_holdings where user_id = uid;
  delete from public.income_sources where user_id = uid;
  delete from public.import_batches where user_id = uid;
  delete from public.financial_accounts where user_id = uid;
  delete from public.categories where user_id = uid;

  -- The per-row audit entries the deletes above just wrote (same transaction,
  -- so same now()) are replaced by one entry for the reset. Earlier history stays.
  delete from public.audit_logs where user_id = uid and created_at = now();
  insert into public.audit_logs (user_id, entity_type, entity_id, action, changed_fields)
  values (uid, 'workspace', null, 'delete', array['reset']);

  perform private.seed_default_categories(uid);

  update public.profiles
     set onboarding_step = 1,
         onboarding_completed_at = null
   where user_id = uid;
end;
$$;

revoke execute on function public.reset_my_data(text) from public, anon;
grant execute on function public.reset_my_data(text) to authenticated;
