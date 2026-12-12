# Database

Supabase Postgres. Three migrations in `supabase/migrations/`, applied in order:

| File                                    | Contents                                                                                                               |
| --------------------------------------- | ---------------------------------------------------------------------------------------------------------------------- |
| `20261210202110_foundation.sql`         | `private` schema, `updated_at` trigger, `profiles`, `categories`, default categories, new-user and email-sync triggers |
| `20261210202111_financial_core.sql`     | All financial tables, indexes, `updated_at` triggers                                                                   |
| `20261210202113_security_and_audit.sql` | Grants, Row Level Security on every table, owner policies, audit trigger                                               |

**Nothing has been applied to a hosted database.** Review the SQL, then apply with `supabase db push` (see README).

## Conventions

- **Money** is `bigint` minor units (paise) with an explicit `currency` (ISO 4217, `^[A-Z]{3}$`). Never `float`/`numeric` for amounts.
- **Rates** are integer basis points (`interest_rate_bp`: 10.5% = 1050).
- **Dates** that are calendar days are `date`; instants are `timestamptz`.
- **Ownership**: every table has `user_id uuid not null default auth.uid() references auth.users on delete cascade`.
- **Cross-table references carry the owner**: child tables reference `(parent_id, user_id) → parent(id, user_id)` through a composite foreign key, so a row can never point at another user's account, category, goal or rule, even with a guessed id. Each parent has `unique (id, user_id)` to support this.
- **Bounded text**: every free-text column has a length check.
- **No secrets or bank credentials** are stored anywhere.

## Tables

| Table                                 | Purpose                                                                                           | Notable rules                                                                                                                                                                                                                                                                                                                               |
| ------------------------------------- | ------------------------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `profiles`                            | Preferences and onboarding state, one per user                                                    | Created by trigger on sign-up. Users can update preference columns only (column-level grant), never `user_id` or `email`. `ai_needs_consent`: AI can't be on without a consent timestamp. `onboarding_step` 1–7.                                                                                                                            |
| `categories`                          | Per-user copy of the default tree (7 expense groups, 22 subcategories, 9 income) plus custom ones | Parent must belong to the same user. Deleting a category keeps its transactions (`on delete set null (category_id)`).                                                                                                                                                                                                                       |
| `financial_accounts`                  | Bank, cash, wallet, card                                                                          | `account_nature` asset/liability; `credit_cards_are_liabilities`. Liability balances are stored positive (amount owed).                                                                                                                                                                                                                     |
| `import_batches`                      | CSV import tracking (Phase 2+)                                                                    |                                                                                                                                                                                                                                                                                                                                             |
| `transactions`                        | The ledger                                                                                        | `amount_minor > 0`; `account_delta_minor` is its signed effect and `abs(delta) = amount` (`delta_is_the_amount`). Transfers must have a `transfer_group_id` and other types must not (`transfers_are_grouped`). Soft delete (`deleted_at`); `authenticated` has no `DELETE`. Partial unique `external_reference` for import de-duplication. |
| `income_sources`                      | Expected income                                                                                   | `net_amount_minor` is the expected take-home per payment. Scheduled kinds need `next_expected_date`; `gross − deductions = net` when both given. Schedule details in `schedule_config` (validated by `lib/finance/schedules.ts`).                                                                                                           |
| `recurring_rules`                     | Commitments (rent, bills, family support…)                                                        | `status` active/paused/cancelled. `end_date ≥ next_due_date`. A rule never creates a paid transaction by itself.                                                                                                                                                                                                                            |
| `recurring_occurrences`               | Scheduled instances of a rule                                                                     | One per rule per date. `confirmed` requires a linked transaction.                                                                                                                                                                                                                                                                           |
| `budgets`                             | Category budgets (Phase 3)                                                                        | Custom periods need an end date.                                                                                                                                                                                                                                                                                                            |
| `savings_goals`, `goal_contributions` | Goals and money set aside                                                                         | Contributions can be negative (withdrawals), never zero. Goals never count toward net worth.                                                                                                                                                                                                                                                |
| `liabilities`                         | Loans and debts                                                                                   | `linked_account_id` marks a debt that _is_ a credit-card account balance, so net worth counts it once.                                                                                                                                                                                                                                      |
| `investment_holdings`                 | Holdings                                                                                          | `valuation_has_date`: a current value needs a valuation date. Without one, the engine uses cost and says so.                                                                                                                                                                                                                                |
| `monthly_snapshots`                   | Cached month totals (Phase 5)                                                                     | Read-only to users. `snapshot_adds_up` enforces `net = assets − liabilities` and `savings = income − expense`.                                                                                                                                                                                                                              |
| `ai_conversations`, `ai_messages`     | AI analyst history (Phase 6)                                                                      | Messages store which computed figures were used, never raw records.                                                                                                                                                                                                                                                                         |
| `notifications`                       | In-app notifications                                                                              | Users can read, delete, and set `read_at` only. Links must be same-site paths.                                                                                                                                                                                                                                                              |
| `audit_logs`                          | Who changed what                                                                                  | Written by trigger. Stores **column names only**, never amounts or descriptions. Users may insert only `action = 'export'` rows for themselves.                                                                                                                                                                                             |

## Row Level Security

- `revoke all … from anon, authenticated`, then grant back only what each table needs. `anon` has no table access at all.
- RLS is **enabled and forced** on all 18 tables.
- Owner policies on every table: `to authenticated using ((select auth.uid()) = user_id) with check ((select auth.uid()) = user_id)`. The `(select …)` form is evaluated once per statement.
- Updates need both `using` and `with check`, so a row can't be moved to another user.

## Triggers and functions

All in the `private` schema (not exposed by the Data API), `security definer` with `set search_path = ''`, and `execute` revoked from `public`.

| Function                                | When                                                                                                                                                                                                                                                                                                                                              |
| --------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `private.handle_new_user()`             | After insert on `auth.users`: creates the profile (name from sign-up metadata) and seeds default categories.                                                                                                                                                                                                                                      |
| `private.sync_profile_email()`          | After email change on `auth.users`: keeps `profiles.email` in step.                                                                                                                                                                                                                                                                               |
| `private.seed_default_categories(uuid)` | Called by the above.                                                                                                                                                                                                                                                                                                                              |
| `private.set_updated_at()`              | Before update on every table with `updated_at`.                                                                                                                                                                                                                                                                                                   |
| `private.audit_change()`                | After insert/update/delete on accounts, transactions, income, rules, budgets, goals, contributions, liabilities, holdings. Records `create`, `update`, `delete` (including a soft delete via `deleted_at`), and `adjust` when an account's opening balance changes. Skips rows whose user has just been deleted, so account deletion can cascade. |

## Migration 4: ledger operations (`20261211100000_ledger_operations.sql`)

New tables (RLS forced, owner-only policies, audited): `income_records` (one row per expected payment: received / partially_received / delayed / cancelled) and `liability_payments` (principal + interest + fees, checked to add up). New columns: `transactions.income_source_id`, `transactions.liability_id`, `notifications.dedupe_key` (unique per user). Users may insert their own notifications (column-limited grant).

Multi-row writes are `security invoker` functions in `public`, executable by `authenticated` only, so RLS applies inside them and each runs as one transaction:

| Function                                                 | Does                                                                                      |
| -------------------------------------------------------- | ----------------------------------------------------------------------------------------- |
| `create_transfer`, `replace_transfer`, `delete_transfer` | Both legs of a transfer, linked by `transfer_group_id`                                    |
| `confirm_recurring_payment`, `skip_recurring_payment`    | Posts (or skips) an occurrence and moves the rule's next due date                         |
| `record_income_payment`, `set_income_status`             | Records received/partial pay or marks it delayed/cancelled; moves the next expected date  |
| `record_debt_payment`                                    | Principal as a transfer out, interest/fees as an expense, lowers the outstanding balance  |
| `import_transactions`, `undo_import`                     | Up to 5,000 rows atomically with a file-hash re-import guard; undo soft-deletes the batch |

Trigger `private.apply_goal_contribution` keeps `savings_goals.current_amount_minor` and status in step with contributions and refuses a withdrawal below zero.

## Migration 5: lock `rls_auto_enable` (`20261211120000_lock_rls_auto_enable.sql`)

New Supabase projects ship `public.rls_auto_enable()`, a SECURITY DEFINER event-trigger helper that `anon` and `authenticated` could call through `/rest/v1/rpc`. This migration revokes that EXECUTE (security advisor lints 0028/0029). It is guarded with `to_regprocedure`, so it does nothing where the function does not exist, such as PGlite. The event trigger keeps working.

**Live project status (2026-12-11):** migrations 1–4 were applied to `bkqrspmtvbdwfrovecvr` by pasting them into the SQL Editor, and migration 5 was run through the MCP. None are recorded in `supabase_migrations`, so do not `supabase db push` them again. Record them with `supabase migration repair --status applied <version>` first.

## Migration 6: app-lock PINs (`20261211130000_device_pins.sql`)

**Status: applied 2026-12-11** to the live project via the MCP, with Barath's yes. The security advisor's WARN that signed-in users can call the three SECURITY DEFINER functions is intended: each checks auth.uid() and touches only the caller's own row.

- Ensures `pgcrypto` in the `extensions` schema (already there on Supabase).
- Table `public.device_pins`: one row per user per phone. Columns: `user_id` (cascade from `auth.users`), `device_id_hash` (sha256 hex of the `fs_device` cookie, checked `^[0-9a-f]{64}$`), `pin_hash` (bcrypt, `bf` cost 8), `failed_attempts` (0–5), `locked_at`, `created_at`, `last_used_at`. Unique on (`user_id`, `device_id_hash`).
- RLS enabled and forced. Users may SELECT and DELETE their own rows only. The SELECT grant lists every column **except `pin_hash`**, so the hash can't be read through the API. No INSERT or UPDATE grant: rows change only through the functions below.
- Three `security definer` functions, `set search_path = ''`, owned by `postgres`, EXECUTE revoked from `public` and `anon` and granted to `authenticated` only. Each acts on `auth.uid()`'s row for the given device hash.

| Function                             | Does                                                                                                                                                                                          |
| ------------------------------------ | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `set_device_pin(p_device, p_pin)`    | Checks 4 digits and refuses trivial PINs (1111, 1234, 4321 …). Stores `crypt(pin, gen_salt('bf', 8))`, clears failures and any lock.                                                          |
| `verify_device_pin(p_device, p_pin)` | Locks the row (`for update`) so parallel guesses can't race. Returns `ok` (resets failures, stamps `last_used_at`), `wrong:<tries left>`, `locked` (5th failure sets `locked_at`), or `none`. |
| `remove_device_pin(p_device)`        | Deletes the row.                                                                                                                                                                              |

## Migration 7: live notifications (`20261211130100_notifications_realtime.sql`)

Adds `public.notifications` to the `supabase_realtime` publication so new rows reach the bell instantly. Realtime enforces the table's RLS per subscriber. Guarded: does nothing where the publication is missing (PGlite) or the table is already published. Changes no data.

**Status: applied 2026-12-11** to the live project via the MCP, with Barath's yes.

## Migration 8: banknote category colours (`20261211140000_banknote_category_colours.sql`)

Replaces `private.seed_default_categories` so new users get the banknote palette (same values as `src/lib/data/default-categories.ts`), and recolours existing default categories only while they still carry their original seed colour, so a colour a user picked is kept. No table or policy changes. **Status: applied to the hosted project 2026-12-11** (38 existing default categories recoloured). `tests/integration/category-colours.test.ts` keeps the SQL and TypeScript colours in step.

## Migration 9: push subscriptions (`20261212100000_push_subscriptions.sql`)

`push_subscriptions` holds one row per device that allowed notifications: the push service endpoint and its two public keys (`p256dh`, `auth`), the user agent, and when it was added and last sent to. RLS forced; a user can read, add and remove only their own rows (no update policy). The scheduled sender (`/api/cron/notify`) reads with the service role and deletes endpoints the push service reports gone. **Status: applied to the hosted project 2026-12-12.**

## Migration 10: wipe my data (`20261212110000_reset_my_data.sql`)

**Status: applied 2026-12-12** to the live project via the MCP, with Barath's yes. Row counts before and after were identical (it only creates the function). Security advisor adds the expected WARN `authenticated_security_definer_function_executable` for `reset_my_data`, like the three PIN functions.

`public.reset_my_data('RESET')` (SECURITY DEFINER, `search_path = ''`, executable by `authenticated` only) deletes every financial record the caller owns in one transaction, children before parents (goals before their contributions, so the "goal can't go below zero" rule never fires), replaces the wipe's per-row audit entries with one `workspace`/`reset` entry, reseeds the default categories and sets onboarding back to step 1. Keeps the login, profile preferences, device PINs, push subscriptions and earlier audit history. Tested in `tests/integration/reset-my-data.test.ts` against the full sample data, including that another user's rows survive. **Status: written, not applied to the hosted project.**

## Tests

`tests/integration/database.test.ts` runs all migrations on Postgres 17 (PGlite) with a minimal Supabase auth shim and checks, among others: the sign-up trigger; category counts; that user A cannot read, update, delete or insert for user B; that `user_id` can't be reassigned; that composite foreign keys block another user's account; that `anon` is denied; that profile identity columns can't be changed; the AI consent rule; ledger constraints; soft delete with audit; deleting a category keeps transactions; and that deleting a user cascades cleanly.

`tests/integration/device-pins.test.ts` runs migration 6 on PGlite with the pgcrypto extension: bcrypt hashing, `pin_hash` unreadable, no direct insert/update, trivial and malformed PINs refused, the 5-try lockout (even the right PIN is refused once locked), reset by setting a new PIN, users kept apart, and `anon` denied.

`tests/integration/seed.test.ts` runs `supabase/seed.sql` twice and checks the resulting figures.

## Seed (local only)

`supabase/seed.sql` creates `demo@finsight.local` / `Demo-pass-2026` and the PRD §32 records dated relative to today. It runs with `supabase db reset` on the **local** stack. Never run it against a hosted project.
