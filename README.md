# FinSight — personal finance analyst

Built by **Viborithm Nexus**, an AI engineering and product innovation studio.

FinSight shows where your money stands (income, spending, savings, net worth and what's coming up) calculated only from your own records, with every figure able to show the sum behind it. India first: INR, Indian digit grouping (₹1,23,456.78), Asia/Kolkata, April–March financial year.

This repository is at **Phase 1, Product Foundation** (PRD §30). See [docs/IMPLEMENTATION_STATUS.md](docs/IMPLEMENTATION_STATUS.md) for exactly what works, what is a placeholder, and what's next.

## What's here

| Area | Status |
| --- | --- |
| Next.js 16 app (App Router, Cache Components, TypeScript strict, Tailwind 4, shadcn/ui) | Done |
| Design system: tokens, light and dark themes, type scale, money and "calculation slip" components | Done |
| Supabase clients (browser, server, proxy session refresh, server-only admin) | Done |
| Database: 18 tables, Row Level Security on all, audit trail, default categories | Done, tested on Postgres 17 (PGlite) |
| Authentication: sign up, email confirmation, sign in, forgot/reset password, sign out (this device, others, everywhere) | Done, needs a Supabase project to run |
| Responsive shell: navy rail, top bar with ⌘K search, Quick add, notifications, phone bottom bar | Done |
| Onboarding: 7 resumable steps (profile, accounts, income, commitments, goals, summary) | Done |
| Overview dashboard: net worth, month-end projection, 6 KPIs, 30-day money calendar, goals, accounts, setup checklist | Done (pulled forward from Phase 3, see status doc) |
| Settings: profile, preferences, theme, AI consent, JSON export, account deletion, password, sessions | Done |
| Transactions, budgets, investments, debts, reports, AI analyst | Planned; each has an honest "not available yet" page |

## Run it

Requirements: Node 24+, pnpm 11, and (for sign-in) a Supabase project.

```bash
pnpm install
cp .env.example .env.local   # fill in the Supabase URL and publishable key
pnpm dev                     # http://localhost:3210
```

**Without Supabase** the app still runs: every private page sends you to `/setup`, which explains how to connect a project, and these work:

- `/preview` – the full Overview calculated live from the PRD §32 sample records (fictional; nothing is saved). `/preview?empty=1` shows a brand-new account.
- `/preview/onboarding?step=1` … `step=7` – the setup wizard.
- `/preview/settings` – the settings page.
- `/sign-in`, `/sign-up`, `/forgot-password` – render and validate; submitting explains that sign-in isn't connected.

The preview routes return 404 in production unless `FINSIGHT_ENABLE_PREVIEW=1`.

## Connect Supabase

1. Create a project (region closest to your users, Mumbai for India).
2. Put `NEXT_PUBLIC_SUPABASE_URL` and `NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY` in `.env.local`. Add `SUPABASE_SECRET_KEY` (server only) if you want "Delete account" to work.
3. **Review** `supabase/migrations/*.sql`, then apply them: `supabase link --project-ref <ref>` and `supabase db push`.
4. Authentication → URL configuration: site URL `http://localhost:3210` (and your production URL); redirect URLs `…/auth/confirm` and `…/auth/callback`.
5. Authentication → Email templates: use the token-hash links in [docs/SECURITY.md](docs/SECURITY.md#email-templates).
6. Restart `pnpm dev`.

For local development with the Supabase CLI, `supabase start` then `supabase db reset` applies the migrations and `supabase/seed.sql`, which creates `demo@finsight.local` / `Demo-pass-2026` with the §32 sample data. The seed is for the local stack only.

## Checks

```bash
pnpm typecheck       # route types + tsc --noEmit
pnpm lint            # ESLint (Next + React Compiler rules)
pnpm test            # Vitest: unit + database integration (152 tests)
pnpm test:coverage   # enforces 90/85/90/90 on finance, calculations, validation
pnpm test:e2e        # Playwright smoke tests, desktop + phone (18 tests)
pnpm build           # production build
pnpm check           # typecheck + lint + test
```

Database tests run the real migrations on an in-memory Postgres 17 (PGlite) with a small Supabase auth shim, so Row Level Security is exercised without any server. E2E tests start the dev server on port 3210 (or reuse a running one). If Playwright's own browser isn't installed, either run `pnpm exec playwright install chromium` or set `PLAYWRIGHT_CHROMIUM_PATH` to an installed Chromium.

## Project layout

```
src/
  app/                 routes: (auth), (dashboard), onboarding, preview, setup, auth/confirm, api/v1
  actions/             server actions (auth, profile, setup records), all re-validate input
  components/          ui (shadcn), layout, dashboard, forms, onboarding, settings, shared
  constants/           navigation, routes
  lib/
    finance/           money (integer paise), ratio (basis points), dates, periods, schedules
    calculations/      ledger totals, balances, net worth, goals, cash plan (pure, framework-free)
    overview/          builds the dashboard figures + their calculation slips
    validation/        Zod schemas shared by browser and server
    supabase/          clients; admin client is server-only
    auth/dal.ts        verified identity (getClaims) for every server read
    data/rows.ts       database row → engine input mappers
  services/records.ts  per-user data loading
  proxy.ts             session refresh + route gating (Next 16's middleware)
supabase/
  migrations/          schema, RLS, audit triggers
  seed.sql             local demo data
tests/
  unit/ integration/ e2e/ support/
docs/                  PRD, architecture, database, calculations, API, security, design, status
```

## Documents

- [docs/PRD.md](docs/PRD.md) – the product requirements, verbatim
- [docs/ARCHITECTURE.md](docs/ARCHITECTURE.md) – how the pieces fit
- [docs/DATABASE.md](docs/DATABASE.md) – tables, constraints, RLS, audit
- [docs/CALCULATIONS.md](docs/CALCULATIONS.md) – every formula, rounding and edge case
- [docs/API.md](docs/API.md) – route handlers and server actions
- [docs/SECURITY.md](docs/SECURITY.md) – auth, RLS, headers, secrets, email templates
- [docs/DESIGN.md](docs/DESIGN.md) – the visual system
- [docs/IMPLEMENTATION_STATUS.md](docs/IMPLEMENTATION_STATUS.md) – done, deviations, blockers, next
