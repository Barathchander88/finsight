# API

Phase 1 has one versioned REST endpoint plus the auth link handlers. All writes from the app's own forms go through **Server Actions** (typed, CSRF-protected POSTs that Next.js generates). The PRD §21 REST endpoints arrive with their modules; the plan is at the end.

## Conventions (all `/api/v1` routes)

- Authentication: the Supabase session cookie. The proxy answers `401` before the handler runs if there is no session, and `503` when Supabase isn't configured.
- Every query runs as the signed-in user, so Row Level Security applies; handlers also filter by `user_id`.
- Errors are JSON: `{ "error": { "code": "…", "message": "plain sentence" } }`. Internal details are never returned.
- Money is integer minor units plus currency, e.g. `{ "amount_minor": 670000, "currency": "INR" }`.
- Responses with personal data send `cache-control: no-store`.

## Route handlers

### `GET /api/v1/me/export`

Downloads everything stored for the signed-in user as JSON (`finsight-export-YYYY-MM-DD.json`): profile, categories, accounts, transactions (including soft-deleted, so history is complete), income sources, commitments and occurrences, budgets, goals and contributions, debts, holdings, snapshots, notifications. Writes an `export` row to `audit_logs`.

| Status | When                                                                                                  |
| ------ | ----------------------------------------------------------------------------------------------------- |
| 200    | Attachment, `{ format: "finsight-export", version: 1, exported_at, note, data: { <table>: rows[] } }` |
| 401    | `unauthenticated`                                                                                     |
| 500    | `export_failed` (names the table that could not be read)                                              |
| 503    | `not_configured`                                                                                      |

### `GET /auth/confirm` and `GET /auth/callback`

Land links from Supabase emails and OAuth providers.

| Query                | Meaning                                                                                         |
| -------------------- | ----------------------------------------------------------------------------------------------- |
| `token_hash`, `type` | Email link (`signup`, `recovery`, `email_change`, `invite`, `magiclink`, `email`) → `verifyOtp` |
| `code`               | PKCE / OAuth code → `exchangeCodeForSession`                                                    |
| `next`               | Where to continue; only same-site paths are accepted (`safeNextPath`)                           |

Success redirects to `next` (a `recovery` link always goes to `/reset-password`); failure redirects to `/sign-in?error=link`.

### `GET /api/v1/transactions/export`

The signed-in user's transactions as CSV (UTF-8 with BOM), with the same filters as the Transactions page (`q`, `type`, `status`, `account`, `category`, `from`, `to`, `tag`, `batch`). Formula-like cells are prefixed with `'` so spreadsheets don't run them. `401` when signed out, `no-store`. The preview has its own `/preview/transactions/export` (404 in production).

`GET /api/v1/me/export` reads every table in pages of 1,000 rows (the Data API caps a single read at 1,000) and now also includes import batches, income records, debt payments and AI history.

## Server actions

All re-validate input with the same Zod schema as the form, take the user from the verified session, and return `{ ok: true, message?, data? }` or `{ ok: false, error, fieldErrors? }`. Without Supabase they return a plain "preview" error.

| Action                                                                                                                            | File                 | Does                                                                                                                                                                            |
| --------------------------------------------------------------------------------------------------------------------------------- | -------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `signInAction`, `signUpAction`, `requestPasswordResetAction`, `updatePasswordAction`, `resendConfirmationAction`, `signOutAction` | `actions/auth.ts`    | Supabase Auth flows. Reset requests answer the same whether or not the email exists.                                                                                            |
| `saveProfileBasicsAction`, `goToOnboardingStepAction`, `completeOnboardingAction`                                                 | `actions/profile.ts` | Onboarding. Progress only moves forward.                                                                                                                                        |
| `updateNameAction`, `updatePreferencesAction`, `updateThemeAction`, `updateAiPreferencesAction`, `markNotificationsReadAction`    | `actions/profile.ts` | Settings. Turning AI on requires consent; consent is timestamped and cleared when withdrawn.                                                                                    |
| `signOutOtherSessionsAction`, `signOutEverywhereAction`, `deleteMyAccountAction`                                                  | `actions/profile.ts` | Sessions and account deletion (needs `SUPABASE_SECRET_KEY`; requires typing DELETE).                                                                                            |
| `createAccountAction`, `createIncomeSourceAction`, `createCommitmentAction`, `createGoalAction` and their `delete…` counterparts  | `actions/setup.ts`   | Records captured in onboarding and Quick add. A foreign or unknown id is reported as "doesn't exist". An account with transactions can't be deleted (archive instead, Phase 2). |

### Added in Phases 2–6

| File                                                              | Actions                                                                                                                                                                          |
| ----------------------------------------------------------------- | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `actions/accounts.ts`                                             | `updateAccountAction`, `setAccountArchivedAction`, `adjustBalanceAction` (recomputes the balance server-side, posts the difference as an adjustment)                             |
| `actions/transactions.ts`                                         | `saveTransactionAction`, `saveTransferAction`, `deleteTransactionsAction`, `setTransactionStatusAction`, `recategoriseAction`, `saveCategoryAction`, `setCategoryArchivedAction` |
| `actions/import.ts`                                               | `importTransactionsAction` (takes raw CSV + mapping, re-parses and re-validates on the server), `undoImportAction`                                                               |
| `actions/income.ts`, `actions/recurring.ts`, `actions/budgets.ts` | Sources/rules/budgets CRUD; receive pay, mark delayed/cancelled; mark paid/skip (next dates computed on the server)                                                              |
| `actions/goals.ts`, `actions/investments.ts`, `actions/debts.ts`  | CRUD; goal contributions/withdrawals; holding valuations; `recordDebtPaymentAction`                                                                                              |
| `actions/notifications.ts`                                        | `syncNotificationsAction` (adds due notifications once, by dedupe key), `markNotificationReadAction`                                                                             |
| `actions/ai.ts`, `actions/preferences.ts`                         | `askAnalystAction`, clear/export history; notification preferences                                                                                                               |

## Planned REST surface (PRD §21)

| Phase | Endpoints                                                                                                       |
| ----- | --------------------------------------------------------------------------------------------------------------- |
| 2     | `/api/v1/accounts`, `/api/v1/transactions` (cursor pagination), `/api/v1/income`, `/api/v1/categories`          |
| 3     | `/api/v1/budgets`, `/api/v1/analytics/overview`, `/api/v1/analytics/cash-flow`, `/api/v1/analytics/expenses`    |
| 4     | `/api/v1/goals` (+ `/:id/contributions`), `/api/v1/investments`, `/api/v1/debts`, `/api/v1/analytics/net-worth` |
| 5     | `/api/v1/analytics/forecast`, `/api/v1/reports/*`                                                               |
| 6     | `/api/v1/ai/chat`, `/api/v1/ai/conversations`                                                                   |

Each will reuse the engine and validation schemas already used by the server actions, so the API and the UI can't disagree.
