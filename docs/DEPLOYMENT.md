# Deployment runbook

**Status: prepared, not performed.** Nothing has been deployed and no migration
has been applied to any hosted database. Every step below that touches a hosted
service needs the owner's go-ahead first.

## 1. Supabase project

1. Create a project (region close to users, e.g. `ap-south-1` Mumbai).
2. Authentication → URL configuration:
   - Site URL: the production URL (e.g. `https://finsight.example.com`).
   - Redirect URLs: `https://<prod>/auth/confirm`, `https://<prod>/auth/callback`, and `http://localhost:3210/**` for development.
3. Authentication → Email templates: optional. Supabase only lets you edit templates once custom SMTP is set up. The default templates work as they are: the link goes through Supabase and lands on `/auth/confirm?code=…` (PKCE), which `src/app/auth/confirm/route.ts` handles, but it must be opened in the same browser that started the sign-up or reset. With custom SMTP you can switch to
   `{{ .SiteURL }}/auth/confirm?token_hash={{ .TokenHash }}&type=<signup|recovery>`, which works from any device.
4. Authentication → Settings: enable leaked-password protection, minimum password
   length 10, and keep "Confirm email" on.
5. Data API: keep `public` exposed; the `private` schema is not exposed.

## 2. Apply the migrations (needs approval)

The migrations in `supabase/migrations/` are tested on Postgres 17 (PGlite)
by `pnpm test`. They must be applied **in order**, once:

| File                                      | What it does                                                                                                                          |
| ----------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------- |
| `20261210202110_foundation.sql`           | profiles, settings, helpers                                                                                                           |
| `20261210202111_financial_core.sql`       | accounts, categories, transactions, income, rules, budgets, goals, holdings, debts, notifications, AI tables                          |
| `20261210202113_security_and_audit.sql`   | forced RLS, audit log, grants                                                                                                         |
| `20261211100000_ledger_operations.sql`    | transfer/payment/import RPCs, income records, debt payments, goal trigger, notification dedupe                                        |
| `20261211120000_lock_rls_auto_enable.sql` | revokes API EXECUTE on Supabase's own `public.rls_auto_enable()` helper (no-op if absent)                                             |
| `20261211130000_device_pins.sql`          | app-lock PINs per phone: `device_pins` + `set/verify/remove_device_pin` (bcrypt, 5-try lockout). **Applied 2026-12-11.** |

```bash
supabase link --project-ref <ref>      # asks for the database password
supabase db push --dry-run             # review the plan first
supabase db push                       # apply (only after approval)
supabase db advisors                   # expect no security warnings
```

Then run `supabase/seed.sql` **only in a development project** (it creates the
fictional sample user from PRD §32). Never seed production.

## 3. Environment variables

Set these in the hosting provider (Production and Preview environments):

| Name                                          | Scope                                | Notes                                                                                                                                                                                                                                              |
| --------------------------------------------- | ------------------------------------ | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `NEXT_PUBLIC_SUPABASE_URL`                    | public                               | Project URL                                                                                                                                                                                                                                        |
| `NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY`        | public                               | `sb_publishable_…`                                                                                                                                                                                                                                 |
| `SUPABASE_SECRET_KEY`                         | **server only, sensitive**           | Used only for "Delete my account"                                                                                                                                                                                                                  |
| `NEXT_PUBLIC_SITE_URL`                        | public                               | Production URL, used in email links                                                                                                                                                                                                                |
| `ANTHROPIC_API_KEY` + `FINSIGHT_AI_ENABLED=1` | **server only, sensitive, optional** | Leave unset to keep the AI Analyst off. Setting both starts paid usage once a user consents. `FINSIGHT_AI_MODEL` overrides the default `claude-haiku-5-5`.                                                                                         |
| `FINSIGHT_ENABLE_PREVIEW`                     | —                                    | Leave unset in production (the preview is then off).                                                                                                                                                                                               |
| `FINSIGHT_UNLOCK_SECRET`                      | **server only, sensitive, optional** | Signs the app-lock cookie. 32+ random characters (`openssl rand -base64 48`). If unset, a key is derived from `SUPABASE_SECRET_KEY`; with neither, the PIN lock can't be turned on. Changing it locks every phone once (users re-enter their PIN). |
| `FINSIGHT_ENABLE_SW`                          | —                                    | Set to `1` only to test the service worker under `next dev`. Production always registers it.                                                                                                                                                       |

## 3a. Installable app (PWA) and the Android APK

FinSight is a Progressive Web App: `src/app/manifest.ts` (opens on the Spend screen, standalone, 192/512 + maskable icons), `src/app/apple-icon.png`, and `public/sw.js` (offline page only; never caches data). Icons are made by `node scripts/generate-icons.mjs`.

- **Android (Chrome):** open the site → Settings → App lock and install → **Install FinSight**, or the browser menu → Install app. The home-screen icon opens straight to Spend.
- **iPhone (Safari):** Share → Add to Home Screen (the button shows these steps).
- Installing needs **HTTPS** (or `localhost`). A phone on the same Wi-Fi opening `http://<laptop-ip>:3210` will run the site but can't install it or register the service worker.
- **An APK** (Play Store or side-loaded) is a Trusted Web Activity wrapping the same site, built with Bubblewrap or PWABuilder from the manifest. It needs a **public HTTPS domain** you control, because the APK is verified against `https://<domain>/.well-known/assetlinks.json` (the signing key's SHA-256). Do this after the production deploy; it's a separate, approval-needing step (Play Console account, signing key).

## 4. Build and deploy (needs approval)

```bash
pnpm install --frozen-lockfile
pnpm check          # typecheck, lint, unit + integration tests
pnpm build
```

On Vercel: import the project, framework Next.js, Node 24+, install command
`pnpm install --frozen-lockfile`, build `pnpm build`. Deploy a Preview first,
run the checks in §5 against it, then promote to Production.

## 5. After deploying

- `/setup` redirects to `/sign-in` (Supabase is configured).
- Sign up with a real inbox, confirm, finish onboarding, add an account, a
  transaction and a transfer; check balances on Accounts.
- Response headers include CSP, `X-Frame-Options: DENY`, HSTS.
- `/preview` returns 404 (the preview is off in production).
- `GET /api/v1/me/export` returns your data as JSON when signed in, 401 when not.
- Server errors appear in the logs as single JSON lines (`src/instrumentation.ts`).
- `/manifest.webmanifest` and `/sw.js` return 200; Chrome DevTools → Application shows the manifest with no errors and the service worker activated.
- On a phone: Settings → App lock → set a PIN; close the app for 10+ minutes, reopen → PIN screen.

## 6. Rollback

- App: promote the previous deployment (Vercel → Deployments → Promote).
- Database: migrations are additive. To undo migration 4, restore from the
  backup taken before §2 (see [BACKUP.md](BACKUP.md)); do not hand-drop objects
  on a live database.

## Live deployment (11 Dec 2026)

- Vercel project `finsight` (team "BARATH CHANDER 's projects", `prj_IJoU2xvrhkGIplVFFkXiO4TkB2kO`), Node 24.x, deployed from this folder with the CLI (`.vercel/project.json` links it; there is no git).
- Production URL: https://finsightapp.vercel.app (since 12 Dec). The old https://finsight-omega-seven.vercel.app alias was removed on 13 Dec (404); Android app 1.0.0 pointed there, so use 1.0.1+ from /download. The team address finsight-barath-chander-s-projects.vercel.app forwards to finsightapp (vercel.json redirects, except /api/).
- Environment (production + preview): `NEXT_PUBLIC_SUPABASE_URL`, `NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY`, `NEXT_PUBLIC_SITE_URL` (https://finsightapp.vercel.app), and `SUPABASE_SECRET_KEY` + `FINSIGHT_UNLOCK_SECRET` as Sensitive. AI variables are not set.
- `.vercelignore` keeps `.env*`, `.mcp.json`, `.claude`, test and build output out of the upload.
- Supabase Auth → URL Configuration needs Site URL = https://finsightapp.vercel.app and `https://finsightapp.vercel.app/**` in Redirect URLs (localhost kept for development).
- Redeploy: `vercel deploy --prod` from this folder (needs a Vercel token or `vercel login`). After rotating the Supabase secret key, update `SUPABASE_SECRET_KEY` in the Vercel project and redeploy.

## Web push and the scheduled notifier (12 Dec 2026)

- Vercel env (production + preview): `NEXT_PUBLIC_VAPID_PUBLIC_KEY`, `VAPID_SUBJECT` (plain), `VAPID_PRIVATE_KEY` and `CRON_SECRET` (Sensitive). Values for this project are in `.env.local`.
- `vercel.json` schedules `/api/cron/notify` at 03:30 UTC (09:00 IST) and `/api/cron/notify/evening` at 13:30 UTC (19:00 IST). On the Hobby plan Vercel may start a run up to an hour late.
- The route answers 401 unless `Authorization: Bearer $CRON_SECRET`; it uses the service-role key to read each onboarded user's records, adds due alerts to their inbox and pushes the new ones (`src/lib/push/`). The response holds counts only.

## Announcing a new version (in-app update notice)

The installed Android app and the home-screen web app load the live site, so every
deploy reaches users the next time they open FinSight; no reinstall. A new APK is
only needed when the Android wrapper changes (name, icon, splash, package), signed
with the same key in `finsight-android/signing/`.

To announce a release, add an entry at the top of `src/lib/releases.ts`
(version `YYYY.MM.DD`, `.2` for a second one that day), then deploy:
- open apps on the old version show "A new version of FinSight is ready"
  (checked on open, on return to the app, and every 30 minutes) with Update now / Later;
- each user gets one "What's new" notice in the bell, and phones with notifications
  on get it as a push at the next scheduled check (9 AM / 7 PM IST);
- `/whats-new` lists every release.
A deploy without a new entry updates silently.
