# Security and privacy

FinSight holds personal financial records. The model is: **deny by default, verify identity on the server, enforce ownership in the database.**

## Authentication

- Supabase Auth, email + password. Passwords: 10+ characters with lower case, upper case and a digit (enforced in `supabase/config.toml` and in the forms).
- Email confirmation is required (`enable_confirmations = true`); changing a password needs a recent sign-in (`secure_password_change = true`).
- The server identifies users with `supabase.auth.getClaims()`, which verifies the JWT signature. `getSession()` is never trusted on the server.
- `src/proxy.ts` refreshes the session on each request and applies Supabase's `no-store` cache headers so authenticated responses are never cached by a CDN.
- Redirect targets after sign-in or email links go through `safeNextPath()`: same-site paths only, no `//host` or backslash tricks.
- Password reset answers identically whether or not the email exists, so accounts can't be discovered.
- Sign-out options: this device, all other devices (`scope: "others"`), everywhere (`scope: "global"`).
- Authorisation never uses `user_metadata` (user-editable). The sign-up name in metadata is only copied into the profile once.

## App lock (PIN on a phone)

"Sign in once, then a 4-digit PIN opens the app on that phone." The PIN is a convenience lock on top of the Supabase session, not a replacement for it: the password session still has to be valid.

- **PIN storage:** bcrypt (`bf`, cost 8) in `device_pins.pin_hash`, written and checked only inside `security definer` functions (migration 6, [DATABASE.md](DATABASE.md)). The hash is never selectable through the API; the PIN itself is never stored or logged.
- **Trivial PINs** (one digit repeated, straight runs such as 1234 or 4321) are refused by Zod and again by the database.
- **Lockout:** 5 wrong PINs lock that phone's PIN; FinSight then signs that phone out and the user signs in with their password. Setting a new PIN in Settings clears the lock. "Forgot PIN" removes the phone's PIN and signs out. Guesses are serialised with a row lock.
- **Cookies** (all `httpOnly`, `SameSite=Lax`, `Secure` in production, path `/`):

| Cookie        | Holds                                                                                           | Life                                     |
| ------------- | ----------------------------------------------------------------------------------------------- | ---------------------------------------- |
| `fs_device`   | Random 32-byte id for this browser. Only its sha256 reaches the database.                       | 1 year                                   |
| `fs_pin`      | `1` when this phone has a PIN: a hint so the proxy needn't query the database on every request. | 1 year, cleared when the PIN is removed  |
| `fs_unlocked` | HMAC-SHA256-signed `{user, device hash, expiry}`; checked with `timingSafeEqual`.               | 10 idle minutes, renewed on each request |

- **Signing key:** `FINSIGHT_UNLOCK_SECRET` (server only, 32+ characters) or, if unset, a key derived from `SUPABASE_SECRET_KEY` with HKDF-SHA256 (the secret itself is never used as the key). With neither, the lock can't be turned on.
- **Enforcement:** `src/proxy.ts` sends locked page loads to `/unlock?next=…` (same-site paths only) and answers `/api/*` with `423 app_locked`. Server actions are not redirected; `withUser` (`src/actions/_shared.ts`) refuses them with "FinSight is locked on this phone" after checking the database row and the signed cookie. Sign-in pages, `/unlock`, `/offline`, `/preview` and the app-shell files stay open.
- **Known limits:** the proxy trusts the `fs_pin` hint, so deleting only that cookie lets locked _pages_ render; every save is still refused by `withUser`'s database check. Actions in `src/actions/setup.ts` (onboarding: create account/commitment) don't go through `withUser` yet, so they skip the lock check. The PIN protects against someone picking up an unlocked phone, not against someone who already holds the session cookies.

## Installable app (PWA) and service worker

- `public/sw.js` caches only the offline page, the app icons, the manifest and hashed `/_next/static` files. Page loads are network-first and fall back to `/offline` with no data on it. It never caches non-GET requests, server actions, `/api/*`, `/auth/*`, or other origins, so no financial data is stored by the service worker.
- `/sw.js` is served with `Cache-Control: no-cache, no-store, must-revalidate` so updates reach phones promptly. It registers only in production or with `FINSIGHT_ENABLE_SW=1`.
- CSP adds `worker-src 'self'` and `manifest-src 'self'`.

## Database

See [DATABASE.md](DATABASE.md). In short: no table access for `anon`; RLS enabled **and forced** on all 18 tables; owner policies with `using` and `with check`; composite foreign keys so references can't cross users; column-level grants so users can't change `profiles.user_id`/`email`; ledger rows can't be hard-deleted by users; audit rows store column names, never values; privileged functions live in an unexposed `private` schema with `search_path = ''` and no public execute.

## Keys and secrets

| Variable                                                           | Where it may be used                                                                                                                                       |
| ------------------------------------------------------------------ | ---------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `NEXT_PUBLIC_SUPABASE_URL`, `NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY` | Browser and server. Safe to expose: RLS decides access.                                                                                                    |
| `FINSIGHT_UNLOCK_SECRET` (optional)                                | **Server only.** Signs the app-lock cookie; 32+ random characters. Falls back to an HKDF key derived from `SUPABASE_SECRET_KEY`.                           |
| `SUPABASE_SECRET_KEY` (or legacy `SUPABASE_SERVICE_ROLE_KEY`)      | **Server only** (`lib/supabase/admin.ts` imports `server-only`). Used solely to delete the signed-in user's own account. Never prefix with `NEXT_PUBLIC_`. |

`.env*` files are git-ignored except `.env.example`, which holds no values.

## Account deletion

Settings → Your data → Delete account (type DELETE). The server deletes the auth user with the secret key; every table cascades from `auth.users`, and Supabase removes the user's sessions and refresh tokens. Access tokens already issued stay valid until they expire, so keep **JWT expiry short** (Supabase default is 1 hour; 15–30 minutes is reasonable for a finance app).

## Browser hardening (`next.config.ts`)

- `Content-Security-Policy`: `default-src 'self'`; scripts from self (plus `'unsafe-inline'` for Next.js bootstrap scripts); connections only to self and the configured Supabase project; `frame-ancestors 'none'`, `form-action 'self'`, `base-uri 'self'`, `object-src 'none'`, `upgrade-insecure-requests` in production.
- `X-Frame-Options: DENY`, `X-Content-Type-Options: nosniff`, `Referrer-Policy: strict-origin-when-cross-origin`, `Permissions-Policy` (camera, microphone, geolocation, payment, USB off), `Cross-Origin-Opener-Policy: same-origin`, HSTS in production. `X-Powered-By` removed.
- Planned hardening: a nonce-based CSP to drop `'unsafe-inline'` for scripts.

## Input handling

- **Statement files:** bank statements (CSV, Excel, PDF) are read **in the browser only**, by `lib/statement/` with SheetJS (`xlsx` 0.20.3, from the official SheetJS CDN tarball; the npm registry copy is outdated) and Mozilla pdf.js (`pdfjs-dist` 6.5.438, legacy build).
  - Both libraries load on demand, only when the user picks such a file, and make no network requests.
  - pdf.js runs in the page: its worker module is imported, which registers `globalThis.pdfjsWorker`. So no worker file, `blob:` URL or `eval` is needed, and the CSP is unchanged.
  - PDF passwords are used once to open the file and never stored or sent.
  - Only the normalised CSV reaches the server, which parses and validates every row itself, as for any CSV.
- Every form is validated by Zod in the browser and **again** in the server action. Money is parsed as text to integer paise (no floats). IDs must be UUIDs. Text lengths are bounded in both Zod and SQL.
- Database errors are mapped to plain messages; raw errors are never shown. The error page shows only a reference digest.

## AI Analyst

- **Ask FinSight makes no network call.** Questions are answered by `lib/assistant/` on FinSight's server from the signed-in user's workspace (loaded under RLS like every page); the workspace never goes to the browser or any outside service, and nothing costs money. Only the question, the answer and a small follow-up context (intent, names already shown, period) travel between browser and server; that context is Zod-validated and ignored if invalid. Questions share the 12-per-minute limit. The preview answers from the fictional sample records through a separate action that is off in production.
- **No provider call happens unless all three hold**: `ANTHROPIC_API_KEY` is set on the server, `FINSIGHT_AI_ENABLED=1`, and the user switched AI on and consented in Settings (consent is timestamped; withdrawing clears it). Without them every answer comes from Ask FinSight's fixed rules, labelled "Worked out from your records by fixed rules"; even with them, the provider is asked only about questions those rules didn't understand.
- The context sent is computed figures only: no notes, references, tags, bank names or email (unit-tested). The model can't change records; its answer is validated against a Zod schema and any figure not in the context is flagged.
- Limits: 12 questions and 4 provider calls per user per minute; 2,000 output tokens per answer; lowest-cost model by default; no automatic fallback calls.
- History is stored only when retention isn't "none" and is purged by age when the page opens; users can clear or export it.

## Notifications and logging

- Notifications are derived from the user's own records and stored once per `dedupe_key`; links must match `^/[A-Za-z0-9/_?=&.-]*$` (database check). Nothing leaves the app.
- Live delivery: the bell subscribes to Supabase Realtime `postgres_changes` (INSERT/UPDATE on `public.notifications`, filtered to the user's id) with the browser client and publishable key. Realtime applies the table's RLS to every subscriber, so a user only ever receives their own rows; `anon` has no grant on the table. The filter is a convenience, not the security boundary. Needs migration 7 (publication); without it the bell still updates on the next sync/refresh.
- Reminder sync runs on load, on tab focus (at most every 2 minutes) and every 5 minutes while visible; `dedupe_key` keeps it idempotent.
- Sound: a two-note chime synthesised with the Web Audio API (no audio file, no network), unlocked on the first tap or key press per browser autoplay rules; muted via a toggle saved in `localStorage` (`finsight:notification-sound`).
- System notifications use the browser Notification API only after the user presses "Allow notifications" (never auto-prompted), and only while the tab is open but hidden. There is no Web Push yet (the service worker only serves the offline page), so nothing arrives when the app is closed.
- `src/instrumentation.ts` logs server errors as one JSON line with the route pattern (never the URL or query), method, error name and digest.

## Email templates

Use token-hash links so confirmation works across devices and with the `/auth/confirm` handler. In the Supabase dashboard (Authentication → Email templates):

- **Confirm signup**: `{{ .SiteURL }}/auth/confirm?token_hash={{ .TokenHash }}&type=signup&next=/onboarding`
- **Reset password**: `{{ .SiteURL }}/auth/confirm?token_hash={{ .TokenHash }}&type=recovery`
- **Change email**: `{{ .SiteURL }}/auth/confirm?token_hash={{ .TokenHash }}&type=email_change`

## Checks in the test suite

- App lock: cookie signing, tampering and the 10-minute expiry, the proxy's lock decision, PIN rules (unit); bcrypt storage, hidden hash and lockout (integration).
- Database: cross-user read/update/delete/insert blocked, `user_id` reassignment blocked, cross-user references blocked, `anon` denied, identity columns locked, audit and export rules.
- E2E: private pages and the API are gated; security headers present; `X-Powered-By` absent.
