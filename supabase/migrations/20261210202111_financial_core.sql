-- FinSight · Migration 2 · Financial core tables
-- Money is bigint minor units (paise). Dates of financial events are `date`
-- (no time, no timezone shift). Every row carries user_id; references between
-- rows use composite (id, user_id) foreign keys so the database itself refuses
-- to link one user's record to another user's account. See docs/DATABASE.md.

-- ---------------------------------------------------------------------------
-- financial_accounts
-- ---------------------------------------------------------------------------
create table public.financial_accounts (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null default auth.uid() references auth.users (id) on delete cascade,
  account_name text not null check (char_length(account_name) between 1 and 80),
  account_type text not null
    check (account_type in ('savings', 'current', 'cash', 'digital_wallet', 'credit_card', 'other')),
  -- asset: balance is money held. liability: balance is money owed (positive).
  account_nature text not null check (account_nature in ('asset', 'liability')),
  institution_name text check (institution_name is null or char_length(institution_name) <= 120),
  currency text not null default 'INR' check (currency ~ '^[A-Z]{3}$'),
  opening_balance_minor bigint not null default 0,
  opening_balance_date date not null default current_date,
  credit_limit_minor bigint check (credit_limit_minor is null or credit_limit_minor >= 0),
  notes text check (notes is null or char_length(notes) <= 1000),
  is_active boolean not null default true,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  constraint financial_accounts_id_user_key unique (id, user_id),
  constraint credit_cards_are_liabilities check (account_type <> 'credit_card' or account_nature = 'liability')
);

create index financial_accounts_user_idx on public.financial_accounts (user_id) where is_active;

-- ---------------------------------------------------------------------------
-- import_batches (before transactions, which reference it)
-- ---------------------------------------------------------------------------
create table public.import_batches (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null default auth.uid() references auth.users (id) on delete cascade,
  filename text not null check (char_length(filename) between 1 and 255),
  file_sha256 text check (file_sha256 is null or file_sha256 ~ '^[0-9a-f]{64}$'),
  total_rows integer not null default 0 check (total_rows >= 0),
  successful_rows integer not null default 0 check (successful_rows >= 0),
  rejected_rows integer not null default 0 check (rejected_rows >= 0),
  duplicate_rows integer not null default 0 check (duplicate_rows >= 0),
  status text not null default 'previewing'
    check (status in ('previewing', 'importing', 'completed', 'failed', 'cancelled')),
  created_at timestamptz not null default now(),
  completed_at timestamptz,
  constraint import_batches_id_user_key unique (id, user_id),
  constraint import_rows_add_up check (successful_rows + rejected_rows + duplicate_rows <= total_rows)
);

create index import_batches_user_idx on public.import_batches (user_id, created_at desc);
-- The same file cannot be completed twice: guards against accidental re-import.
create unique index import_batches_no_reimport
  on public.import_batches (user_id, file_sha256) where status = 'completed' and file_sha256 is not null;

-- ---------------------------------------------------------------------------
-- transactions: the ledger
-- ---------------------------------------------------------------------------
create table public.transactions (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null default auth.uid() references auth.users (id) on delete cascade,
  account_id uuid not null,
  category_id uuid,
  title text not null check (char_length(title) between 1 and 140),
  transaction_type text not null check (transaction_type in ('income', 'expense', 'transfer', 'refund', 'adjustment')),
  -- Size of the movement, always positive.
  amount_minor bigint not null check (amount_minor > 0),
  -- Signed effect on the account balance (see docs/CALCULATIONS.md §6).
  account_delta_minor bigint not null,
  transaction_date date not null,
  status text not null default 'posted' check (status in ('posted', 'pending')),
  payment_method text
    check (payment_method is null or payment_method in ('upi', 'card', 'net_banking', 'cash', 'cheque', 'wallet', 'auto_debit', 'other')),
  -- Both legs of a transfer share a group id.
  transfer_group_id uuid,
  external_reference text check (external_reference is null or char_length(external_reference) <= 200),
  notes text check (notes is null or char_length(notes) <= 2000),
  tags text[] not null default '{}' check (cardinality(tags) <= 20),
  source text not null default 'manual' check (source in ('manual', 'import', 'recurring', 'system')),
  import_batch_id uuid,
  -- Soft delete: deleted rows stay for the audit trail but never reach reports.
  deleted_at timestamptz,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  constraint transactions_id_user_key unique (id, user_id),
  constraint transactions_account_fk foreign key (account_id, user_id)
    references public.financial_accounts (id, user_id),
  constraint transactions_category_fk foreign key (category_id, user_id)
    references public.categories (id, user_id) on delete set null (category_id),
  constraint transactions_import_fk foreign key (import_batch_id, user_id)
    references public.import_batches (id, user_id) on delete set null (import_batch_id),
  constraint delta_is_the_amount check (abs(account_delta_minor) = amount_minor),
  constraint transfers_are_grouped check ((transaction_type = 'transfer') = (transfer_group_id is not null))
);

create index transactions_user_date_idx on public.transactions (user_id, transaction_date desc) where deleted_at is null;
create index transactions_account_idx on public.transactions (account_id, transaction_date) where deleted_at is null;
create index transactions_category_idx on public.transactions (category_id) where category_id is not null;
create index transactions_transfer_group_idx on public.transactions (transfer_group_id) where transfer_group_id is not null;
create index transactions_import_batch_idx on public.transactions (import_batch_id) where import_batch_id is not null;
-- Bank references are unique per account when present (duplicate import guard).
create unique index transactions_external_reference_key
  on public.transactions (user_id, account_id, external_reference)
  where external_reference is not null and deleted_at is null;

-- ---------------------------------------------------------------------------
-- income_sources: salary, freelance and other income, with their pay schedules
-- ---------------------------------------------------------------------------
create table public.income_sources (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null default auth.uid() references auth.users (id) on delete cascade,
  source_name text not null check (char_length(source_name) between 1 and 80),
  income_type text not null check (income_type in ('salary', 'freelance', 'business', 'rental', 'interest', 'dividends', 'gifts', 'reimbursements', 'other')),
  amount_basis text not null default 'take_home' check (amount_basis in ('take_home', 'gross')),
  gross_amount_minor bigint check (gross_amount_minor is null or gross_amount_minor >= 0),
  deduction_amount_minor bigint check (deduction_amount_minor is null or deduction_amount_minor >= 0),
  -- Expected take-home per payment. Never counted as received until a transaction is posted.
  net_amount_minor bigint not null check (net_amount_minor > 0),
  payroll_frequency text not null
    check (payroll_frequency in ('monthly', 'twice_monthly', 'fortnightly', 'weekly', 'every_10_days', 'custom', 'irregular')),
  next_expected_date date,
  schedule_config jsonb not null default '{}'::jsonb check (jsonb_typeof(schedule_config) = 'object'),
  default_account_id uuid,
  is_active boolean not null default true,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  constraint income_sources_id_user_key unique (id, user_id),
  constraint income_sources_account_fk foreign key (default_account_id, user_id)
    references public.financial_accounts (id, user_id) on delete set null (default_account_id),
  constraint scheduled_income_has_next_date
    check (payroll_frequency in ('twice_monthly', 'irregular') or next_expected_date is not null),
  constraint gross_minus_deductions_is_net
    check (gross_amount_minor is null or deduction_amount_minor is null or gross_amount_minor - deduction_amount_minor = net_amount_minor)
);

create index income_sources_user_idx on public.income_sources (user_id) where is_active;
create index income_sources_account_idx on public.income_sources (default_account_id) where default_account_id is not null;

-- ---------------------------------------------------------------------------
-- recurring_rules and recurring_occurrences
-- A rule never creates a paid transaction by itself: it produces scheduled
-- occurrences, which link to a transaction only once payment is confirmed.
-- ---------------------------------------------------------------------------
create table public.recurring_rules (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null default auth.uid() references auth.users (id) on delete cascade,
  title text not null check (char_length(title) between 1 and 80),
  commitment_kind text not null default 'other'
    check (commitment_kind in ('rent', 'family_support', 'bills', 'loan_payment', 'subscription', 'insurance', 'salary', 'other')),
  amount_minor bigint not null check (amount_minor > 0),
  transaction_type text not null default 'expense' check (transaction_type in ('expense', 'income', 'transfer')),
  category_id uuid,
  account_id uuid,
  frequency text not null check (frequency in ('daily', 'weekly', 'monthly', 'quarterly', 'annually', 'custom')),
  interval_config jsonb not null default '{}'::jsonb check (jsonb_typeof(interval_config) = 'object'),
  next_due_date date not null,
  end_date date,
  reminder_days_before smallint not null default 3 check (reminder_days_before between 0 and 30),
  status text not null default 'active' check (status in ('active', 'paused', 'cancelled')),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  constraint recurring_rules_id_user_key unique (id, user_id),
  constraint recurring_rules_category_fk foreign key (category_id, user_id)
    references public.categories (id, user_id) on delete set null (category_id),
  constraint recurring_rules_account_fk foreign key (account_id, user_id)
    references public.financial_accounts (id, user_id) on delete set null (account_id),
  constraint recurring_end_after_start check (end_date is null or end_date >= next_due_date)
);

create index recurring_rules_user_due_idx on public.recurring_rules (user_id, next_due_date) where status = 'active';
create index recurring_rules_category_idx on public.recurring_rules (category_id) where category_id is not null;
create index recurring_rules_account_idx on public.recurring_rules (account_id) where account_id is not null;

create table public.recurring_occurrences (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null default auth.uid() references auth.users (id) on delete cascade,
  recurring_rule_id uuid not null,
  scheduled_date date not null,
  expected_amount_minor bigint not null check (expected_amount_minor > 0),
  status text not null default 'scheduled' check (status in ('scheduled', 'confirmed', 'skipped')),
  linked_transaction_id uuid,
  created_at timestamptz not null default now(),
  constraint recurring_occurrences_rule_fk foreign key (recurring_rule_id, user_id)
    references public.recurring_rules (id, user_id) on delete cascade,
  constraint recurring_occurrences_transaction_fk foreign key (linked_transaction_id, user_id)
    references public.transactions (id, user_id) on delete set null (linked_transaction_id),
  constraint recurring_occurrences_once unique (recurring_rule_id, scheduled_date),
  constraint confirmed_needs_transaction check (status <> 'confirmed' or linked_transaction_id is not null)
);

create index recurring_occurrences_user_date_idx on public.recurring_occurrences (user_id, scheduled_date);
create index recurring_occurrences_transaction_idx on public.recurring_occurrences (linked_transaction_id) where linked_transaction_id is not null;

-- ---------------------------------------------------------------------------
-- budgets
-- ---------------------------------------------------------------------------
create table public.budgets (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null default auth.uid() references auth.users (id) on delete cascade,
  name text not null check (char_length(name) between 1 and 80),
  category_id uuid,
  amount_minor bigint not null check (amount_minor > 0),
  period_type text not null check (period_type in ('weekly', 'monthly', 'quarterly', 'yearly', 'custom')),
  start_date date not null,
  end_date date,
  rollover_enabled boolean not null default false,
  alert_threshold smallint not null default 75 check (alert_threshold between 1 and 100),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  constraint budgets_category_fk foreign key (category_id, user_id)
    references public.categories (id, user_id) on delete set null (category_id),
  constraint custom_budget_has_end check (period_type <> 'custom' or end_date is not null),
  constraint budget_dates_ordered check (end_date is null or end_date >= start_date)
);

create index budgets_user_idx on public.budgets (user_id, start_date);
create index budgets_category_idx on public.budgets (category_id) where category_id is not null;

-- ---------------------------------------------------------------------------
-- savings_goals and goal_contributions
-- Goal money is an earmark on money already in accounts: it never adds to net worth.
-- ---------------------------------------------------------------------------
create table public.savings_goals (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null default auth.uid() references auth.users (id) on delete cascade,
  name text not null check (char_length(name) between 1 and 80),
  category text not null default 'custom'
    check (category in ('emergency_fund', 'travel', 'electronics', 'education', 'vehicle', 'house', 'wedding', 'debt_repayment', 'custom')),
  target_amount_minor bigint not null check (target_amount_minor > 0),
  current_amount_minor bigint not null default 0 check (current_amount_minor >= 0),
  target_date date,
  priority text not null default 'medium' check (priority in ('high', 'medium', 'low')),
  description text check (description is null or char_length(description) <= 1000),
  status text not null default 'active' check (status in ('active', 'achieved', 'paused', 'archived')),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  constraint savings_goals_id_user_key unique (id, user_id)
);

create index savings_goals_user_idx on public.savings_goals (user_id) where status in ('active', 'achieved');

create table public.goal_contributions (
  id uuid primary key default gen_random_uuid(),
  goal_id uuid not null,
  user_id uuid not null default auth.uid() references auth.users (id) on delete cascade,
  -- Negative amounts are withdrawals from the goal.
  amount_minor bigint not null check (amount_minor <> 0),
  contribution_date date not null,
  source_account_id uuid,
  notes text check (notes is null or char_length(notes) <= 500),
  created_at timestamptz not null default now(),
  constraint goal_contributions_goal_fk foreign key (goal_id, user_id)
    references public.savings_goals (id, user_id) on delete cascade,
  constraint goal_contributions_account_fk foreign key (source_account_id, user_id)
    references public.financial_accounts (id, user_id) on delete set null (source_account_id)
);

create index goal_contributions_goal_idx on public.goal_contributions (goal_id, contribution_date);
create index goal_contributions_user_idx on public.goal_contributions (user_id);
create index goal_contributions_account_idx on public.goal_contributions (source_account_id) where source_account_id is not null;

-- ---------------------------------------------------------------------------
-- liabilities (debts)
-- ---------------------------------------------------------------------------
create table public.liabilities (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null default auth.uid() references auth.users (id) on delete cascade,
  name text not null check (char_length(name) between 1 and 80),
  lender text check (lender is null or char_length(lender) <= 120),
  liability_type text not null
    check (liability_type in ('personal_loan', 'education_loan', 'home_loan', 'vehicle_loan', 'credit_card', 'informal_loan', 'other')),
  original_principal_minor bigint check (original_principal_minor is null or original_principal_minor >= 0),
  outstanding_balance_minor bigint not null check (outstanding_balance_minor >= 0),
  -- Annual rate in basis points: 10.5% = 1050.
  interest_rate_bp integer check (interest_rate_bp is null or interest_rate_bp between 0 and 100000),
  monthly_payment_minor bigint check (monthly_payment_minor is null or monthly_payment_minor >= 0),
  minimum_due_minor bigint check (minimum_due_minor is null or minimum_due_minor >= 0),
  next_due_date date,
  start_date date,
  expected_closure_date date,
  -- Set when this debt is the same money as a credit-card account balance, so it is counted once.
  linked_account_id uuid,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  constraint liabilities_account_fk foreign key (linked_account_id, user_id)
    references public.financial_accounts (id, user_id) on delete set null (linked_account_id)
);

create index liabilities_user_idx on public.liabilities (user_id);
create index liabilities_account_idx on public.liabilities (linked_account_id) where linked_account_id is not null;

-- ---------------------------------------------------------------------------
-- investment_holdings: user-entered valuations only (no fictional live prices)
-- ---------------------------------------------------------------------------
create table public.investment_holdings (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null default auth.uid() references auth.users (id) on delete cascade,
  investment_name text not null check (char_length(investment_name) between 1 and 120),
  asset_type text not null
    check (asset_type in ('mutual_fund', 'stock', 'etf', 'fixed_deposit', 'gold', 'bond', 'crypto', 'other')),
  institution text check (institution is null or char_length(institution) <= 120),
  investment_date date,
  units numeric(24, 8) check (units is null or units > 0),
  invested_amount_minor bigint not null check (invested_amount_minor >= 0),
  current_value_minor bigint check (current_value_minor is null or current_value_minor >= 0),
  valuation_date date,
  notes text check (notes is null or char_length(notes) <= 1000),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  constraint valuation_has_date check ((current_value_minor is null) = (valuation_date is null))
);

create index investment_holdings_user_idx on public.investment_holdings (user_id);

-- ---------------------------------------------------------------------------
-- monthly_snapshots: frozen month-end figures for fast history
-- ---------------------------------------------------------------------------
create table public.monthly_snapshots (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users (id) on delete cascade,
  period_start date not null,
  period_end date not null,
  income_minor bigint not null,
  expense_minor bigint not null,
  savings_minor bigint not null,
  assets_minor bigint not null,
  liabilities_minor bigint not null,
  net_worth_minor bigint not null,
  generated_at timestamptz not null default now(),
  constraint monthly_snapshots_once unique (user_id, period_start, period_end),
  constraint snapshot_dates_ordered check (period_end >= period_start),
  constraint snapshot_adds_up check (net_worth_minor = assets_minor - liabilities_minor and savings_minor = income_minor - expense_minor)
);

-- ---------------------------------------------------------------------------
-- AI analyst conversations (kept apart from the financial ledger)
-- ---------------------------------------------------------------------------
create table public.ai_conversations (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null default auth.uid() references auth.users (id) on delete cascade,
  title text not null default 'New conversation' check (char_length(title) between 1 and 120),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  constraint ai_conversations_id_user_key unique (id, user_id)
);

create index ai_conversations_user_idx on public.ai_conversations (user_id, updated_at desc);

create table public.ai_messages (
  id uuid primary key default gen_random_uuid(),
  conversation_id uuid not null,
  user_id uuid not null default auth.uid() references auth.users (id) on delete cascade,
  role text not null check (role in ('user', 'assistant')),
  content text not null check (char_length(content) between 1 and 20000),
  -- Which computed figures and period the answer used. Never raw records.
  context_metadata jsonb not null default '{}'::jsonb check (jsonb_typeof(context_metadata) = 'object'),
  created_at timestamptz not null default now(),
  constraint ai_messages_conversation_fk foreign key (conversation_id, user_id)
    references public.ai_conversations (id, user_id) on delete cascade
);

create index ai_messages_conversation_idx on public.ai_messages (conversation_id, created_at);
create index ai_messages_user_idx on public.ai_messages (user_id);

-- ---------------------------------------------------------------------------
-- notifications (in-app)
-- ---------------------------------------------------------------------------
create table public.notifications (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users (id) on delete cascade,
  kind text not null
    check (kind in ('bill_due', 'budget_threshold', 'budget_exceeded', 'salary_expected', 'salary_delayed', 'goal_milestone', 'goal_deadline', 'import_completed', 'unusual_spending', 'system')),
  title text not null check (char_length(title) between 1 and 140),
  body text check (body is null or char_length(body) <= 1000),
  link text check (link is null or link ~ '^/[A-Za-z0-9/_?=&.-]*$'),
  read_at timestamptz,
  created_at timestamptz not null default now()
);

create index notifications_user_idx on public.notifications (user_id, created_at desc);

-- ---------------------------------------------------------------------------
-- audit_logs: who changed what, without copying amounts or descriptions
-- ---------------------------------------------------------------------------
create table public.audit_logs (
  id uuid primary key default gen_random_uuid(),
  user_id uuid references auth.users (id) on delete cascade,
  entity_type text not null check (char_length(entity_type) between 1 and 60),
  entity_id uuid,
  action text not null check (action in ('create', 'update', 'delete', 'export', 'import', 'adjust')),
  -- Names of changed columns only; values are never copied here.
  changed_fields text[] not null default '{}',
  created_at timestamptz not null default now()
);

create index audit_logs_user_idx on public.audit_logs (user_id, created_at desc);
create index audit_logs_entity_idx on public.audit_logs (entity_type, entity_id);

-- ---------------------------------------------------------------------------
-- updated_at triggers
-- ---------------------------------------------------------------------------
do $$
declare
  t text;
begin
  foreach t in array array[
    'financial_accounts', 'transactions', 'income_sources', 'recurring_rules', 'budgets',
    'savings_goals', 'liabilities', 'investment_holdings', 'ai_conversations'
  ] loop
    execute format(
      'create trigger %I before update on public.%I for each row execute function private.set_updated_at()',
      t || '_set_updated_at', t
    );
  end loop;
end;
$$;
