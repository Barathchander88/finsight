-- =============================================================================
-- FinSight development seed — PRD §32 sample data.
--
-- LOCAL DEVELOPMENT ONLY. `supabase db reset` runs this against the local
-- stack. Never run it against a hosted project.
--
-- Creates the user demo@finsight.local (password: Demo-pass-2026) if it does
-- not exist, then gives it the same fictional records as the /preview page,
-- dated relative to today so the dashboard always has a current month:
--   accounts  Primary Bank ₹25,000 · Secondary Bank ₹10,000 · Cash ₹3,000 ·
--             Credit Card ₹5,000 owed (opening balances at the end of last month)
--   income    Salary ₹28,000 on the 1st · Freelance ₹5,000 (irregular)
--   commitments  Rent ₹6,700 · Family support ₹3,000 · Electricity & internet
--             ₹1,000 · Streaming ₹199
--   goal      Emergency fund ₹15,000 of ₹50,000
--   holdings  Mutual funds invested ₹10,000, valued ₹10,500
-- Expected Overview for the current month: income ₹33,000, expenses ₹16,200,
-- net savings ₹16,800, net worth ₹60,300 (see tests/unit/overview.test.ts).
-- =============================================================================

do $seed$
declare
  demo_email constant text := 'demo@finsight.local';
  uid uuid;
  month_start date := date_trunc('month', current_date)::date;
  opening date := (date_trunc('month', current_date) - interval '1 day')::date;
  prev_start date := date_trunc('month', current_date - interval '1 month')::date;
  month_end date := (date_trunc('month', current_date) + interval '1 month - 1 day')::date;
  today_day int := extract(day from current_date)::int;
  acc_primary uuid; acc_secondary uuid; acc_cash uuid; acc_card uuid;
  transfer_group uuid := gen_random_uuid();
begin
  select id into uid from auth.users where email = demo_email;

  if uid is null then
    -- Local Supabase ships pgcrypto in the extensions schema.
    uid := gen_random_uuid();
    insert into auth.users (
      instance_id, id, aud, role, email, encrypted_password, email_confirmed_at,
      raw_app_meta_data, raw_user_meta_data, created_at, updated_at,
      confirmation_token, recovery_token, email_change, email_change_token_new
    ) values (
      '00000000-0000-0000-0000-000000000000', uid, 'authenticated', 'authenticated', demo_email,
      extensions.crypt('Demo-pass-2026', extensions.gen_salt('bf')), now(),
      '{"provider":"email","providers":["email"]}', '{"full_name":"Demo User"}', now(), now(),
      '', '', '', ''
    );
    insert into auth.identities (id, user_id, provider_id, identity_data, provider, last_sign_in_at, created_at, updated_at)
    values (gen_random_uuid(), uid, uid::text, jsonb_build_object('sub', uid::text, 'email', demo_email), 'email', now(), now(), now());
  end if;

  -- Start from a clean slate for this user only.
  delete from public.liabilities where user_id = uid;
  delete from public.investment_holdings where user_id = uid;
  delete from public.savings_goals where user_id = uid;
  delete from public.recurring_rules where user_id = uid;
  delete from public.income_sources where user_id = uid;
  delete from public.transactions where user_id = uid;
  delete from public.financial_accounts where user_id = uid;

  update public.profiles
     set full_name = 'Demo User', onboarding_step = 7, onboarding_completed_at = now()
   where user_id = uid;

  insert into public.financial_accounts (user_id, account_name, account_type, account_nature, opening_balance_minor, opening_balance_date)
  values (uid, 'Primary Bank', 'savings', 'asset', 2500000, opening) returning id into acc_primary;
  insert into public.financial_accounts (user_id, account_name, account_type, account_nature, opening_balance_minor, opening_balance_date)
  values (uid, 'Secondary Bank', 'savings', 'asset', 1000000, opening) returning id into acc_secondary;
  insert into public.financial_accounts (user_id, account_name, account_type, account_nature, opening_balance_minor, opening_balance_date)
  values (uid, 'Cash Wallet', 'cash', 'asset', 300000, opening) returning id into acc_cash;
  insert into public.financial_accounts (user_id, account_name, account_type, account_nature, opening_balance_minor, opening_balance_date)
  values (uid, 'Credit Card', 'credit_card', 'liability', 500000, opening) returning id into acc_card;

  -- Transactions: (account, title, type, amount, signed delta, day). This
  -- month's days never go past today.
  insert into public.transactions (user_id, account_id, title, transaction_type, amount_minor, account_delta_minor, transaction_date, transfer_group_id)
  select uid, t.account_id, t.title, t.kind, t.amount, t.delta, t.on_date,
         case when t.kind = 'transfer' then transfer_group end
  from (values
    -- Previous month: on or before the opening date, so balances are unaffected.
    (acc_primary, 'Salary',              'income',  2800000,  2800000, prev_start),
    (acc_primary, 'Rent',                'expense',  670000,  -670000, prev_start + 4),
    (acc_primary, 'Family support',      'expense',  300000,  -300000, prev_start + 9),
    (acc_card,    'Groceries',           'expense',  360000,   360000, prev_start + 13),
    (acc_cash,    'Local travel',        'expense',  120000,  -120000, prev_start + 17),
    (acc_primary, 'Electricity & internet', 'expense', 110000, -110000, least(prev_start + 19, opening)),
    -- This month.
    (acc_primary, 'Salary',              'income',  2800000,  2800000, month_start + least(0, today_day - 1)),
    (acc_primary, 'Freelance project',   'income',   500000,   500000, month_start + least(2, today_day - 1)),
    (acc_primary, 'Rent',                'expense',  670000,  -670000, month_start + least(4, today_day - 1)),
    (acc_card,    'Groceries',           'expense',  240000,   240000, month_start + least(5, today_day - 1)),
    (acc_card,    'Dining out',          'expense',  160000,   160000, month_start + least(7, today_day - 1)),
    (acc_cash,    'Local travel',        'expense',   90000,   -90000, month_start + least(6, today_day - 1)),
    (acc_primary, 'Mobile recharge',     'expense',   60000,   -60000, month_start + least(7, today_day - 1)),
    (acc_primary, 'Electricity & internet', 'expense', 100000, -100000, month_start + least(8, today_day - 1)),
    (acc_primary, 'Family support',      'expense',  300000,  -300000, month_start + least(9, today_day - 1)),
    -- Paying the card from the bank is a transfer: two legs, never a second expense.
    (acc_primary, 'Credit card payment', 'transfer', 500000,  -500000, month_start + least(8, today_day - 1)),
    (acc_card,    'Credit card payment', 'transfer', 500000,  -500000, month_start + least(8, today_day - 1))
  ) as t(account_id, title, kind, amount, delta, on_date);

  insert into public.investment_holdings (user_id, investment_name, asset_type, invested_amount_minor, current_value_minor, valuation_date)
  values (uid, 'Mutual Funds', 'mutual_fund', 1000000, 1050000, month_start);

  insert into public.liabilities (user_id, name, liability_type, outstanding_balance_minor, linked_account_id)
  values (uid, 'Credit Card', 'credit_card', 500000, acc_card);

  insert into public.income_sources (user_id, source_name, income_type, net_amount_minor, payroll_frequency, next_expected_date, schedule_config, default_account_id)
  values
    (uid, 'Salary', 'salary', 2800000, 'monthly', month_end + 1, '{"dayOfMonth":1}', acc_primary),
    (uid, 'Freelance', 'freelance', 500000, 'irregular', null, '{}', acc_primary);

  insert into public.recurring_rules (user_id, title, commitment_kind, amount_minor, frequency, next_due_date, account_id)
  values
    (uid, 'Rent', 'rent', 670000, 'monthly', month_end + 5, acc_primary),
    (uid, 'Family support', 'family_support', 300000, 'monthly', month_end + 10, acc_primary),
    (uid, 'Electricity & internet', 'bills', 100000, 'monthly',
       case when today_day < 20 then month_start + 19 else month_end + 20 end, acc_primary),
    (uid, 'Streaming subscription', 'subscription', 19900, 'monthly', current_date + 3, acc_card);

  insert into public.savings_goals (user_id, name, category, target_amount_minor, current_amount_minor, target_date, priority)
  values (uid, 'Emergency fund', 'emergency_fund', 5000000, 1500000,
          make_date(extract(year from current_date)::int + 1, extract(month from current_date)::int, 28), 'high');
end
$seed$;
