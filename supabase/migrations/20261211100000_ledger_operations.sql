-- FinSight · Migration 4 · Ledger operations
-- Income records, debt repayments, goal contribution totals, notification sync,
-- and the multi-row operations that must succeed or fail as one: transfers,
-- confirming a scheduled payment, recording pay, repaying a debt, CSV import.
--
-- Every function here is SECURITY INVOKER: it runs as the signed-in caller, so
-- Row Level Security and the composite (id, user_id) foreign keys still decide
-- what it can touch. A function only saves several rows in one transaction.
-- See docs/DATABASE.md §Operations.

-- ---------------------------------------------------------------------------
-- Composite keys so child tables can prove ownership
-- ---------------------------------------------------------------------------
alter table public.liabilities add constraint liabilities_id_user_key unique (id, user_id);
alter table public.budgets add constraint budgets_id_user_key unique (id, user_id);

-- ---------------------------------------------------------------------------
-- transactions: optional links used by income and debt reporting
-- ---------------------------------------------------------------------------
alter table public.transactions
  add column income_source_id uuid,
  add column liability_id uuid,
  add constraint transactions_income_source_fk foreign key (income_source_id, user_id)
    references public.income_sources (id, user_id) on delete set null (income_source_id),
  add constraint transactions_liability_fk foreign key (liability_id, user_id)
    references public.liabilities (id, user_id) on delete set null (liability_id);

create index transactions_income_source_idx on public.transactions (income_source_id) where income_source_id is not null;
create index transactions_liability_idx on public.transactions (liability_id) where liability_id is not null;

-- ---------------------------------------------------------------------------
-- income_records: what happened to an expected payment.
-- An expected payment with no row here is simply "expected". A row is written
-- only when the user records it as received, partly received, delayed or
-- cancelled. Received money always comes with a posted income transaction.
-- ---------------------------------------------------------------------------
create table public.income_records (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null default auth.uid() references auth.users (id) on delete cascade,
  income_source_id uuid not null,
  expected_date date not null,
  expected_amount_minor bigint not null check (expected_amount_minor > 0),
  status text not null check (status in ('received', 'partially_received', 'delayed', 'cancelled')),
  received_amount_minor bigint not null default 0 check (received_amount_minor >= 0),
  received_date date,
  linked_transaction_id uuid,
  note text check (note is null or char_length(note) <= 500),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  constraint income_records_source_fk foreign key (income_source_id, user_id)
    references public.income_sources (id, user_id) on delete cascade,
  constraint income_records_transaction_fk foreign key (linked_transaction_id, user_id)
    references public.transactions (id, user_id) on delete set null (linked_transaction_id),
  constraint income_records_once unique (income_source_id, expected_date),
  constraint received_has_money check (
    status not in ('received', 'partially_received') or (received_amount_minor > 0 and received_date is not null)
  ),
  constraint partial_is_partial check (status <> 'partially_received' or received_amount_minor < expected_amount_minor)
);

create index income_records_user_idx on public.income_records (user_id, expected_date desc);
create index income_records_transaction_idx on public.income_records (linked_transaction_id) where linked_transaction_id is not null;

-- ---------------------------------------------------------------------------
-- liability_payments: each repayment split into principal and charges.
-- Principal leaves the account as a transfer (it reduces the debt, it is not
-- spending). Interest and fees are posted as an expense.
-- ---------------------------------------------------------------------------
create table public.liability_payments (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null default auth.uid() references auth.users (id) on delete cascade,
  liability_id uuid not null,
  payment_date date not null,
  amount_minor bigint not null check (amount_minor > 0),
  principal_minor bigint not null check (principal_minor >= 0),
  interest_minor bigint not null default 0 check (interest_minor >= 0),
  fees_minor bigint not null default 0 check (fees_minor >= 0),
  from_account_id uuid,
  principal_transaction_id uuid,
  charges_transaction_id uuid,
  notes text check (notes is null or char_length(notes) <= 500),
  created_at timestamptz not null default now(),
  constraint liability_payments_liability_fk foreign key (liability_id, user_id)
    references public.liabilities (id, user_id) on delete cascade,
  constraint liability_payments_account_fk foreign key (from_account_id, user_id)
    references public.financial_accounts (id, user_id) on delete set null (from_account_id),
  constraint liability_payments_principal_tx_fk foreign key (principal_transaction_id, user_id)
    references public.transactions (id, user_id) on delete set null (principal_transaction_id),
  constraint liability_payments_charges_tx_fk foreign key (charges_transaction_id, user_id)
    references public.transactions (id, user_id) on delete set null (charges_transaction_id),
  constraint payment_parts_add_up check (principal_minor + interest_minor + fees_minor = amount_minor)
);

create index liability_payments_liability_idx on public.liability_payments (liability_id, payment_date desc);
create index liability_payments_user_idx on public.liability_payments (user_id);
create index liability_payments_account_idx on public.liability_payments (from_account_id) where from_account_id is not null;
create index liability_payments_principal_tx_idx on public.liability_payments (principal_transaction_id) where principal_transaction_id is not null;
create index liability_payments_charges_tx_idx on public.liability_payments (charges_transaction_id) where charges_transaction_id is not null;

-- ---------------------------------------------------------------------------
-- notifications: idempotent generation
-- The app derives notifications from the user's own records; dedupe_key makes
-- "budget Groceries passed 75% in December" appear once, however often the
-- check runs. Users may insert only into their own inbox, only these columns.
-- ---------------------------------------------------------------------------
alter table public.notifications add column dedupe_key text check (dedupe_key is null or char_length(dedupe_key) <= 200);
create unique index notifications_dedupe_key on public.notifications (user_id, dedupe_key) where dedupe_key is not null;

grant insert (user_id, kind, title, body, link, dedupe_key) on public.notifications to authenticated;
create policy notifications_insert_own on public.notifications
  for insert to authenticated with check ((select auth.uid()) = user_id);

-- ---------------------------------------------------------------------------
-- Privileges, RLS, audit and updated_at for the new tables
-- ---------------------------------------------------------------------------
grant select, insert, update, delete on public.income_records to authenticated;
grant select, insert, update, delete on public.liability_payments to authenticated;

do $$
declare
  t text;
begin
  foreach t in array array['income_records', 'liability_payments'] loop
    execute format('alter table public.%I enable row level security', t);
    execute format('alter table public.%I force row level security', t);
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
    execute format(
      'create trigger %I after insert or update or delete on public.%I for each row execute function private.audit_change()',
      t || '_audit', t);
  end loop;
end;
$$;

create trigger income_records_set_updated_at
  before update on public.income_records
  for each row execute function private.set_updated_at();

-- ---------------------------------------------------------------------------
-- Goal totals follow contributions
-- savings_goals.current_amount_minor is kept equal to the opening amount plus
-- every contribution, and the goal's status follows the total. Runs as the
-- caller, so it can only touch the caller's own goal.
-- ---------------------------------------------------------------------------
create or replace function private.apply_goal_contribution()
returns trigger
language plpgsql
set search_path = ''
as $$
declare
  delta bigint := case tg_op when 'INSERT' then new.amount_minor when 'DELETE' then -old.amount_minor
                              else new.amount_minor - old.amount_minor end;
  goal uuid := coalesce(new.goal_id, old.goal_id);
begin
  update public.savings_goals g
     set current_amount_minor = g.current_amount_minor + delta,
         status = case
           when g.status in ('paused', 'archived') then g.status
           when g.current_amount_minor + delta >= g.target_amount_minor then 'achieved'
           else 'active'
         end
   where g.id = goal;
  return coalesce(new, old);
exception
  when check_violation then
    raise exception 'A withdrawal cannot take a goal below zero' using errcode = '23514';
end;
$$;

create trigger goal_contributions_apply
  after insert or update of amount_minor or delete on public.goal_contributions
  for each row execute function private.apply_goal_contribution();

grant usage on schema private to authenticated;
revoke execute on function private.apply_goal_contribution() from public;
grant execute on function private.apply_goal_contribution() to authenticated;

-- ---------------------------------------------------------------------------
-- Helpers
-- ---------------------------------------------------------------------------
create or replace function private.require_user()
returns uuid
language plpgsql
stable
set search_path = ''
as $$
declare
  uid uuid := auth.uid();
begin
  if uid is null then
    raise exception 'Not signed in' using errcode = '42501';
  end if;
  return uid;
end;
$$;

-- Signed effect of money leaving (direction -1) or arriving (+1) on an account.
-- Asset accounts hold money; liability accounts (cards) record what is owed.
create or replace function private.account_delta(p_account uuid, p_amount bigint, p_direction integer)
returns bigint
language plpgsql
stable
set search_path = ''
as $$
declare
  nature text;
begin
  select account_nature into nature from public.financial_accounts where id = p_account;
  if nature is null then
    raise exception 'Account not found' using errcode = '23503';
  end if;
  return case when nature = 'asset' then p_direction * p_amount else -p_direction * p_amount end;
end;
$$;

revoke execute on function private.require_user() from public;
revoke execute on function private.account_delta(uuid, bigint, integer) from public;
grant execute on function private.require_user() to authenticated;
grant execute on function private.account_delta(uuid, bigint, integer) to authenticated;

-- ---------------------------------------------------------------------------
-- Transfers: two legs, one group, one transaction (PRD §8.5)
-- ---------------------------------------------------------------------------
create or replace function public.create_transfer(
  p_from_account uuid,
  p_to_account uuid,
  p_amount_minor bigint,
  p_date date,
  p_title text,
  p_status text default 'posted',
  p_notes text default null,
  p_tags text[] default '{}'
)
returns uuid
language plpgsql
security invoker
set search_path = ''
as $$
declare
  uid uuid := private.require_user();
  grp uuid := gen_random_uuid();
begin
  if p_from_account = p_to_account then
    raise exception 'Choose two different accounts' using errcode = '23514';
  end if;
  if p_amount_minor is null or p_amount_minor <= 0 then
    raise exception 'Amount must be more than zero' using errcode = '23514';
  end if;

  insert into public.transactions
    (user_id, account_id, title, transaction_type, amount_minor, account_delta_minor, transaction_date, status,
     transfer_group_id, notes, tags, payment_method)
  values
    (uid, p_from_account, p_title, 'transfer', p_amount_minor, private.account_delta(p_from_account, p_amount_minor, -1),
     p_date, p_status, grp, p_notes, coalesce(p_tags, '{}'), 'net_banking'),
    (uid, p_to_account, p_title, 'transfer', p_amount_minor, private.account_delta(p_to_account, p_amount_minor, 1),
     p_date, p_status, grp, p_notes, coalesce(p_tags, '{}'), 'net_banking');

  return grp;
end;
$$;

-- Editing a transfer retires both old legs and writes two new ones atomically,
-- so the audit trail shows exactly what changed.
create or replace function public.replace_transfer(
  p_group uuid,
  p_from_account uuid,
  p_to_account uuid,
  p_amount_minor bigint,
  p_date date,
  p_title text,
  p_status text default 'posted',
  p_notes text default null,
  p_tags text[] default '{}'
)
returns uuid
language plpgsql
security invoker
set search_path = ''
as $$
declare
  retired integer;
begin
  perform private.require_user();
  update public.transactions set deleted_at = now()
   where transfer_group_id = p_group and transaction_type = 'transfer' and deleted_at is null;
  get diagnostics retired = row_count;
  if retired <> 2 then
    raise exception 'Transfer not found' using errcode = 'P0002';
  end if;
  return public.create_transfer(p_from_account, p_to_account, p_amount_minor, p_date, p_title, p_status, p_notes, p_tags);
end;
$$;

create or replace function public.delete_transfer(p_group uuid)
returns void
language plpgsql
security invoker
set search_path = ''
as $$
declare
  retired integer;
begin
  perform private.require_user();
  update public.transactions set deleted_at = now()
   where transfer_group_id = p_group and transaction_type = 'transfer' and deleted_at is null;
  get diagnostics retired = row_count;
  if retired = 0 then
    raise exception 'Transfer not found' using errcode = 'P0002';
  end if;
end;
$$;

-- ---------------------------------------------------------------------------
-- Scheduled payments: a rule never pays itself (PRD §11, §27 rule 6).
-- Confirming writes the posted transaction, marks the occurrence confirmed and
-- moves the rule to its next due date, together.
-- p_next_due is computed by the app from the rule's schedule; null ends the rule.
-- ---------------------------------------------------------------------------
create or replace function public.confirm_recurring_payment(
  p_rule uuid,
  p_scheduled_date date,
  p_amount_minor bigint,
  p_paid_date date,
  p_account uuid,
  p_next_due date
)
returns uuid
language plpgsql
security invoker
set search_path = ''
as $$
declare
  uid uuid := private.require_user();
  r public.recurring_rules%rowtype;
  tx uuid;
  direction integer;
begin
  select * into r from public.recurring_rules where id = p_rule for update;
  if not found then
    raise exception 'Commitment not found' using errcode = 'P0002';
  end if;
  if r.transaction_type = 'transfer' then
    raise exception 'Record a scheduled transfer from Transactions' using errcode = '23514';
  end if;
  if p_next_due is not null and p_next_due <= p_scheduled_date then
    raise exception 'The next due date must be after this one' using errcode = '23514';
  end if;

  direction := case when r.transaction_type = 'income' then 1 else -1 end;

  insert into public.transactions
    (user_id, account_id, category_id, title, transaction_type, amount_minor, account_delta_minor,
     transaction_date, status, source, payment_method)
  values
    (uid, p_account, r.category_id, r.title, r.transaction_type, p_amount_minor,
     private.account_delta(p_account, p_amount_minor, direction), p_paid_date, 'posted', 'recurring', 'auto_debit')
  returning id into tx;

  insert into public.recurring_occurrences
    (user_id, recurring_rule_id, scheduled_date, expected_amount_minor, status, linked_transaction_id)
  values (uid, p_rule, p_scheduled_date, r.amount_minor, 'confirmed', tx)
  on conflict (recurring_rule_id, scheduled_date)
  do update set status = 'confirmed', linked_transaction_id = excluded.linked_transaction_id;

  update public.recurring_rules
     set next_due_date = coalesce(p_next_due, next_due_date),
         status = case when p_next_due is null then 'cancelled' else status end
   where id = p_rule;

  return tx;
end;
$$;

create or replace function public.skip_recurring_payment(p_rule uuid, p_scheduled_date date, p_next_due date)
returns void
language plpgsql
security invoker
set search_path = ''
as $$
declare
  uid uuid := private.require_user();
  r public.recurring_rules%rowtype;
begin
  select * into r from public.recurring_rules where id = p_rule for update;
  if not found then
    raise exception 'Commitment not found' using errcode = 'P0002';
  end if;
  if p_next_due is not null and p_next_due <= p_scheduled_date then
    raise exception 'The next due date must be after this one' using errcode = '23514';
  end if;

  insert into public.recurring_occurrences (user_id, recurring_rule_id, scheduled_date, expected_amount_minor, status)
  values (uid, p_rule, p_scheduled_date, r.amount_minor, 'skipped')
  on conflict (recurring_rule_id, scheduled_date) do update set status = 'skipped';

  update public.recurring_rules
     set next_due_date = coalesce(p_next_due, next_due_date),
         status = case when p_next_due is null then 'cancelled' else status end
   where id = p_rule;
end;
$$;

-- ---------------------------------------------------------------------------
-- Income: recording pay (PRD §7, §27 rule 5)
-- p_next_expected moves the source on once this payment is settled; pass null
-- to leave the schedule where it is (e.g. waiting for the rest of a partial).
-- ---------------------------------------------------------------------------
create or replace function public.record_income_payment(
  p_source uuid,
  p_expected_date date,
  p_amount_minor bigint,
  p_received_date date,
  p_account uuid,
  p_category uuid,
  p_next_expected date
)
returns uuid
language plpgsql
security invoker
set search_path = ''
as $$
declare
  uid uuid := private.require_user();
  s public.income_sources%rowtype;
  tx uuid;
  already bigint;
  total bigint;
begin
  select * into s from public.income_sources where id = p_source for update;
  if not found then
    raise exception 'Income source not found' using errcode = 'P0002';
  end if;
  if p_amount_minor is null or p_amount_minor <= 0 then
    raise exception 'Amount must be more than zero' using errcode = '23514';
  end if;

  insert into public.transactions
    (user_id, account_id, category_id, title, transaction_type, amount_minor, account_delta_minor,
     transaction_date, status, income_source_id)
  values
    (uid, p_account, p_category, s.source_name, 'income', p_amount_minor,
     private.account_delta(p_account, p_amount_minor, 1), p_received_date, 'posted', p_source)
  returning id into tx;

  select coalesce(received_amount_minor, 0) into already
    from public.income_records where income_source_id = p_source and expected_date = p_expected_date;
  total := coalesce(already, 0) + p_amount_minor;

  insert into public.income_records
    (user_id, income_source_id, expected_date, expected_amount_minor, status, received_amount_minor, received_date, linked_transaction_id)
  values
    (uid, p_source, p_expected_date, s.net_amount_minor,
     case when total >= s.net_amount_minor then 'received' else 'partially_received' end,
     total, p_received_date, tx)
  on conflict (income_source_id, expected_date) do update
    set received_amount_minor = excluded.received_amount_minor,
        received_date = excluded.received_date,
        linked_transaction_id = excluded.linked_transaction_id,
        status = case when excluded.received_amount_minor >= public.income_records.expected_amount_minor
                      then 'received' else 'partially_received' end;

  if p_next_expected is not null then
    if p_next_expected <= p_expected_date then
      raise exception 'The next expected date must be after this one' using errcode = '23514';
    end if;
    update public.income_sources set next_expected_date = p_next_expected where id = p_source;
  end if;

  return tx;
end;
$$;

create or replace function public.set_income_status(
  p_source uuid,
  p_expected_date date,
  p_status text,
  p_note text,
  p_next_expected date
)
returns void
language plpgsql
security invoker
set search_path = ''
as $$
declare
  uid uuid := private.require_user();
  s public.income_sources%rowtype;
begin
  if p_status not in ('delayed', 'cancelled') then
    raise exception 'Use record_income_payment for money received' using errcode = '23514';
  end if;
  select * into s from public.income_sources where id = p_source for update;
  if not found then
    raise exception 'Income source not found' using errcode = 'P0002';
  end if;

  insert into public.income_records (user_id, income_source_id, expected_date, expected_amount_minor, status, note)
  values (uid, p_source, p_expected_date, s.net_amount_minor, p_status, p_note)
  on conflict (income_source_id, expected_date) do update
    set status = excluded.status, note = excluded.note
    where public.income_records.received_amount_minor = 0;

  if p_status = 'cancelled' and p_next_expected is not null then
    if p_next_expected <= p_expected_date then
      raise exception 'The next expected date must be after this one' using errcode = '23514';
    end if;
    update public.income_sources set next_expected_date = p_next_expected where id = p_source;
  end if;
end;
$$;

-- ---------------------------------------------------------------------------
-- Debt repayment (PRD §14): principal is a transfer out of the account that
-- reduces the debt; interest and fees are an expense.
-- ---------------------------------------------------------------------------
create or replace function public.record_debt_payment(
  p_liability uuid,
  p_date date,
  p_principal_minor bigint,
  p_interest_minor bigint,
  p_fees_minor bigint,
  p_account uuid,
  p_charges_category uuid,
  p_notes text
)
returns uuid
language plpgsql
security invoker
set search_path = ''
as $$
declare
  uid uuid := private.require_user();
  d public.liabilities%rowtype;
  payment uuid := gen_random_uuid();
  principal_tx uuid;
  charges_tx uuid;
  charges bigint := coalesce(p_interest_minor, 0) + coalesce(p_fees_minor, 0);
begin
  select * into d from public.liabilities where id = p_liability for update;
  if not found then
    raise exception 'Debt not found' using errcode = 'P0002';
  end if;
  if d.linked_account_id is not null then
    raise exception 'This debt is a card account: record a transfer to the card instead' using errcode = '23514';
  end if;
  if coalesce(p_principal_minor, 0) < 0 or charges < 0 or coalesce(p_principal_minor, 0) + charges <= 0 then
    raise exception 'Enter the amount paid' using errcode = '23514';
  end if;
  if p_principal_minor > d.outstanding_balance_minor then
    raise exception 'Principal is more than the outstanding balance' using errcode = '23514';
  end if;

  if p_principal_minor > 0 then
    insert into public.transactions
      (user_id, account_id, title, transaction_type, amount_minor, account_delta_minor, transaction_date,
       status, transfer_group_id, liability_id, notes, payment_method)
    values
      (uid, p_account, d.name || ' · principal', 'transfer', p_principal_minor,
       private.account_delta(p_account, p_principal_minor, -1), p_date, 'posted', payment, p_liability, p_notes, 'auto_debit')
    returning id into principal_tx;
  end if;

  if charges > 0 then
    insert into public.transactions
      (user_id, account_id, category_id, title, transaction_type, amount_minor, account_delta_minor,
       transaction_date, status, liability_id, notes, payment_method)
    values
      (uid, p_account, p_charges_category, d.name || ' · interest and fees', 'expense', charges,
       private.account_delta(p_account, charges, -1), p_date, 'posted', p_liability, p_notes, 'auto_debit')
    returning id into charges_tx;
  end if;

  insert into public.liability_payments
    (id, user_id, liability_id, payment_date, amount_minor, principal_minor, interest_minor, fees_minor,
     from_account_id, principal_transaction_id, charges_transaction_id, notes)
  values
    (payment, uid, p_liability, p_date, coalesce(p_principal_minor, 0) + charges, coalesce(p_principal_minor, 0),
     coalesce(p_interest_minor, 0), coalesce(p_fees_minor, 0), p_account, principal_tx, charges_tx, p_notes);

  update public.liabilities
     set outstanding_balance_minor = outstanding_balance_minor - coalesce(p_principal_minor, 0)
   where id = p_liability;

  return payment;
end;
$$;

-- ---------------------------------------------------------------------------
-- CSV import (PRD §17): the batch and every accepted row land together or not
-- at all. Rows arrive already validated by the app and are re-checked here by
-- the table constraints. The same file cannot be completed twice.
-- ---------------------------------------------------------------------------
create or replace function public.import_transactions(
  p_account uuid,
  p_filename text,
  p_file_sha256 text,
  p_rows jsonb,
  p_total_rows integer,
  p_rejected_rows integer,
  p_duplicate_rows integer
)
returns uuid
language plpgsql
security invoker
set search_path = ''
as $$
declare
  uid uuid := private.require_user();
  batch uuid;
  inserted integer;
begin
  if jsonb_typeof(p_rows) <> 'array' or jsonb_array_length(p_rows) = 0 then
    raise exception 'Choose at least one row to import' using errcode = '23514';
  end if;
  if jsonb_array_length(p_rows) > 5000 then
    raise exception 'Import up to 5,000 rows at a time' using errcode = '23514';
  end if;

  if exists (
    select 1 from jsonb_to_recordset(p_rows) as r(transaction_type text)
     where r.transaction_type not in ('income', 'expense', 'refund')
  ) then
    raise exception 'Imported rows must be income, expenses or refunds' using errcode = '23514';
  end if;

  insert into public.import_batches (user_id, filename, file_sha256, total_rows, rejected_rows, duplicate_rows, status)
  values (uid, p_filename, p_file_sha256, p_total_rows, p_rejected_rows, p_duplicate_rows, 'importing')
  returning id into batch;

  insert into public.transactions
    (user_id, account_id, category_id, title, transaction_type, amount_minor, account_delta_minor,
     transaction_date, status, external_reference, notes, source, import_batch_id)
  select uid, p_account, r.category_id, r.title, r.transaction_type, r.amount_minor,
         private.account_delta(p_account, r.amount_minor, case when r.transaction_type in ('income', 'refund') then 1 else -1 end),
         r.transaction_date, 'posted', nullif(r.external_reference, ''), r.notes, 'import', batch
    from jsonb_to_recordset(p_rows) as r(
      title text, transaction_type text, amount_minor bigint, transaction_date date,
      category_id uuid, external_reference text, notes text
    );
  get diagnostics inserted = row_count;

  update public.import_batches
     set successful_rows = inserted, status = 'completed', completed_at = now()
   where id = batch;

  return batch;
end;
$$;

-- Undo removes every row of a completed import (soft delete) in one step.
create or replace function public.undo_import(p_batch uuid)
returns integer
language plpgsql
security invoker
set search_path = ''
as $$
declare
  removed integer;
begin
  perform private.require_user();
  update public.import_batches set status = 'cancelled' where id = p_batch and status = 'completed';
  if not found then
    raise exception 'Import not found' using errcode = 'P0002';
  end if;
  update public.transactions set deleted_at = now() where import_batch_id = p_batch and deleted_at is null;
  get diagnostics removed = row_count;
  return removed;
end;
$$;

-- ---------------------------------------------------------------------------
-- Function privileges: signed-in users only
-- ---------------------------------------------------------------------------
do $$
declare
  f text;
begin
  foreach f in array array[
    'public.create_transfer(uuid, uuid, bigint, date, text, text, text, text[])',
    'public.replace_transfer(uuid, uuid, uuid, bigint, date, text, text, text, text[])',
    'public.delete_transfer(uuid)',
    'public.confirm_recurring_payment(uuid, date, bigint, date, uuid, date)',
    'public.skip_recurring_payment(uuid, date, date)',
    'public.record_income_payment(uuid, date, bigint, date, uuid, uuid, date)',
    'public.set_income_status(uuid, date, text, text, date)',
    'public.record_debt_payment(uuid, date, bigint, bigint, bigint, uuid, uuid, text)',
    'public.import_transactions(uuid, text, text, jsonb, integer, integer, integer)',
    'public.undo_import(uuid)'
  ] loop
    execute format('revoke execute on function %s from public, anon', f);
    execute format('grant execute on function %s to authenticated', f);
  end loop;
end;
$$;
