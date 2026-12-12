# Architecture

One Next.js application (PRD §20: "modular within one application"), backed by Supabase Postgres and Supabase Auth.

```
Browser ──► proxy.ts ──► Server Components / Server Actions / Route Handlers ──► Supabase (Postgres + RLS, Auth)
              │                 │
              │                 └─► lib/calculations (pure) ─► lib/overview (figures + calculation slips)
              └─ refreshes the session cookie, gates private routes
```

## Layers

| Layer               | Where                     | Rules                                                                                                                                                                                                                  |
| ------------------- | ------------------------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Money and dates     | `src/lib/finance`         | Integer minor units only (BigInt where values can grow), basis points for ratios, date-only ISO strings (`IsoDate`) in UTC arithmetic. No `Date` time zones leak in; "today" is resolved once, in the user's timezone. |
| Calculation engine  | `src/lib/calculations`    | Pure functions over plain inputs (`types.ts`). No React, no Supabase, no AI. Every formula in [CALCULATIONS.md](CALCULATIONS.md).                                                                                      |
| Figures for screens | `src/lib/overview`        | `buildOverview()` turns records into display-ready figures. Each figure carries a `CalcSlip` (operands, operators, result, basis) so the UI can show its working.                                                      |
| Validation          | `src/lib/validation`      | Zod schemas used by the form in the browser **and** re-run in the server action. Transforms output database column names.                                                                                              |
| Identity            | `src/lib/auth/dal.ts`     | `getSessionUser()` uses `supabase.auth.getClaims()` (verifies the JWT), never `getSession()`. `requireOnboardedProfile()` redirects unfinished users to onboarding.                                                    |
| Data access         | `src/services/records.ts` | Loads one user's records, filtered by `user_id` (RLS enforces it anyway), and maps rows through `lib/data/rows.ts` Zod parsers.                                                                                        |
| Mutations           | `src/actions/*`           | Server actions: re-validate, set `user_id` from the verified session, map database error codes to plain messages, revalidate affected routes.                                                                          |
| UI                  | `src/components`          | shadcn/ui primitives in `ui/`; app components by area. Server components by default; client components only for interaction.                                                                                           |

## Rendering (Next.js 16 Cache Components)

`next.config.ts` enables `cacheComponents` and `partialPrefetching`. Consequences, applied throughout:

- Layouts render a **static shell** (rail, top bar, bottom bar) that is prerendered and prefetched once per route.
- Anything that reads the session, cookies or search params sits inside `<Suspense>` with a skeleton: the top-bar controls, the Overview body, Settings, Onboarding.
- `createClient()` reads `cookies()` _before_ anything else, so session-dependent code can never be prerendered at build time.
- The preview routes call `await io()` before reading the clock (`next/cache`), as Cache Components requires.

The build output marks private pages as **Partial Prerender** (static shell + streamed content) and auth pages as static.

## Routing

| Route                                                      | Access                | Notes                                                                                  |
| ---------------------------------------------------------- | --------------------- | -------------------------------------------------------------------------------------- |
| `/sign-in`, `/sign-up`, `/forgot-password`, `/check-email` | Public                | Signed-in visitors are sent to `/overview`.                                            |
| `/auth/confirm`, `/auth/callback`                          | Public                | Land email links (token hash) and OAuth/PKCE codes; continue to a same-site path only. |
| `/reset-password`, `/onboarding`                           | Signed in             |                                                                                        |
| `/overview`, `/settings`, module routes                    | Signed in + onboarded | Module routes are "not available yet" pages driven by `constants/navigation.ts`.       |
| `/api/v1/*`                                                | Signed in             | JSON errors: 401 signed out, 503 when Supabase is not configured.                      |
| `/setup`                                                   | Public                | Shown instead of the app until Supabase is configured.                                 |
| `/preview/*`                                               | Development only      | Sample data, no database; 404 in production unless `FINSIGHT_ENABLE_PREVIEW=1`.        |

`src/proxy.ts` (Next 16's replacement for `middleware.ts`) refreshes the Supabase session on every request and applies the gates above. It is an optimistic navigation gate; authorisation is enforced again by `getClaims()` where data is read, and finally by RLS in the database.

## State and preferences

- The reporting period lives in the URL (`?period=last-3-months`, or `?period=custom&from=…&to=…`), so it survives reloads and can be shared.
- Currency, locale, date format, timezone, financial-year start and theme live on `profiles` and reach client components through `AppPrefsProvider`.
- Quick add dialogs open from the top bar, ⌘K, the phone's add button and empty states through one window event (`openQuickAdd(kind)`).

## Why these choices

- **Server Actions for Phase 1 writes** instead of the `/api/v1` REST surface: the only writers are this app's own forms, and actions give typed, CSRF-protected calls with no extra client code. The versioned REST endpoints in PRD §21 arrive with their modules (Phase 2+); see [API.md](API.md).
- **Pure engine, separate from the UI**: the same functions will serve the dashboard, reports, exports and the AI layer (which must only explain figures the engine produced).
- **PGlite for database tests**: real Postgres 17 semantics (constraints, RLS, triggers) in-process, without starting or touching any database server.
