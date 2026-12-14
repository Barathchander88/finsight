# FinSight admin panel

Owner-only product administration at `/admin`. FinSight product only: no studio
business, CRM, campaigns or website. Status: built locally on 13 Dec 2026;
migrations 11–16 were **applied** to the hosted project on 14 Dec 2026.

## Rules

- Only the owner opens it. The owner is named by Supabase user id (UUID) in the
  server-only env var `FINSIGHT_ADMIN_USER_IDS`. Empty or malformed = nobody.
- Authorisation is checked on the server three times: the proxy (plain 404 to
  everyone else, no sign-in redirect), `requireAdmin()` in the layout, every page
  and every action, and database grants (server key only).
- Ordinary sign-in, records and Row Level Security are unchanged.
- No customer money data: the read functions return counts, dates and status
  only. No "sign in as user", no browsing anyone's records.
- No paid services, no new dependencies. Every figure is a count of real rows,
  with its source printed under it.

## Routes

| Route | Shows |
|---|---|
| `/admin` | Accounts, joined in 7/30 days, finished setup, active 7/30 days, open feedback, push and PIN uptake, AI switched on, last reminder run; new accounts and active people per day |
| `/admin/users` | Paged list with email search: joined, last sign-in, last active, setup step, transaction count, status. `/admin/users/[id]`: status plus record counts per area; block or restore sign-in (audited). Every view of a summary is audited |
| `/admin/analytics` | 7/30/90 days: transactions added per day, AI questions per day (count only), people per area, setup step distribution, notifications created and read by kind |
| `/admin/feedback` | Inbox by status, private notes, status changes. Users send from Settings → Feedback and see their own status |
| `/admin/notifications` | Draft → confirm → send to inboxes (once per person), optionally to phones |
| `/admin/subscriptions` | Everyone is on Free (real count); the design for later |
| `/admin/system-health` | Release, database version, reminder runs, server errors by day/route/name, which env vars are set (never values), switches in effect |
| `/admin/audit-logs` | Every admin action, filterable, read-only |
| `/admin/settings` | Sign-ups open, AI paused, push paused, banner |

## Database (migrations 11–16)

All new objects revoke everything from `anon` and `authenticated` (Supabase's
default grants would otherwise apply) and grant only to `service_role`, except
`feedback`, where signed-in users may add and read their own rows.

| Migration | Objects |
|---|---|
| 11 `admin_foundation` | `admin_audit_logs` (append-only: no update/delete grant, plus a trigger), `admin_kpis()` |
| 12 `admin_analytics` | `admin_user_list`, `admin_user_summary`, `admin_daily_series`, `admin_feature_adoption`, `admin_onboarding_funnel`, `admin_notification_stats` |
| 13 `admin_system_health` | `cron_runs`, `app_errors`, `admin_record_error()`, `admin_migration_version()` |
| 14 `feedback` | `feedback` (own rows; status changes by server only), `feedback_notes` (server only) |
| 15 `admin_broadcasts` | `admin_broadcasts`, `admin_send_broadcast()` (notifications of kind `system`, dedupe `broadcast:<id>`) |
| 16 `product_settings` | `product_settings` with defaults equal to today's behaviour |

The read functions are `SECURITY DEFINER` (they read `auth.users`) with
`search_path = ''`, in `public` because exposing a new schema would change the
Data API settings; execution is revoked from `public`, `anon` and
`authenticated`.

Subscriptions (not created): `plans` (code, name, limits) and `subscriptions`
(user, plan, status, provider, provider reference, period end; users read their
own row, only a signed provider webhook writes). Card details never reach FinSight.

## Code

- `src/lib/admin/owner.ts` (pure owner check), `src/lib/admin/dal.ts`
  (`requireAdmin`, `requireAdminDb`, `recordAdminAction`), `src/services/admin.ts`
  (loaders), `src/actions/admin.ts` (`withAdmin` actions), `src/lib/validation/admin.ts`.
- `src/lib/settings/product*.ts`: switches, cached about a minute, `updateTag` on save,
  defaults when unreadable.
- Hooks into existing code: `src/proxy.ts`, `src/actions/auth.ts` (sign-ups),
  `src/lib/ai/available.ts` (AI pause), `src/app/api/cron/notify/route.ts`
  (run history, push pause), `src/instrumentation.ts` (error counts),
  `src/app/(dashboard)/layout.tsx` (banner), Settings → Feedback.

## Known limits

- "Active" = changed at least one record (from `audit_logs`); there are no page views.
- Closing sign-ups covers FinSight's form; block them fully in Supabase Auth too.
- A blocked user's already-issued session lasts until its token expires (~1 hour).
- No two-step sign-in requirement yet (optional next step: Supabase TOTP, free).

## Release and rollback

1. Review and apply migrations 11–16 to the hosted project (in order).
2. Set `FINSIGHT_ADMIN_USER_IDS` in Vercel (Production) to the owner's user id.
3. Deploy; check `/admin` as the owner and as someone else (404).

Rollback: Vercel instant rollback of the deployment; removing the env var closes
the panel. Code tolerates missing tables (falls back to defaults). Undo SQL:

```sql
drop function if exists public.admin_send_broadcast(uuid), public.admin_record_error(text, text, text),
  public.admin_migration_version(), public.admin_notification_stats(integer), public.admin_onboarding_funnel(),
  public.admin_feature_adoption(), public.admin_daily_series(integer), public.admin_user_summary(uuid),
  public.admin_user_list(integer, integer, text), public.admin_kpis();
drop table if exists public.product_settings, public.admin_broadcasts, public.feedback_notes, public.feedback,
  public.app_errors, public.cron_runs;
drop trigger if exists admin_audit_logs_append_only on public.admin_audit_logs;
drop table if exists public.admin_audit_logs;
drop function if exists private.admin_audit_append_only();
```

Export `feedback` and `admin_audit_logs` before dropping them.
