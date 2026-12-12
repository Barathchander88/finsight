<!-- BEGIN:nextjs-agent-rules -->

## This is NOT the Next.js you know

This version has breaking changes — APIs, conventions, and file structure may all differ from your training data. Read the relevant guide in `node_modules/next/dist/docs/` (resolved from this file's directory; in monorepos the `next` package may not be visible from the repo root) before writing any code. Heed deprecation notices.

This block is written and re-added by `next dev` — verify at `node_modules/next/dist/server/lib/generate-agent-files.js`. Removing it from a diff only re-creates the uncommitted change; committing it with your work keeps the tree clean.

<!-- END:nextjs-agent-rules -->

<!-- BEGIN:nextjs-agent-upgrade -->

## Next.js upgrade reminders

Upgrade reminders emitted by this project's installed Next.js CLI during `next dev` or `next build` are part of the `experimental.agentUpgrade` workflow. Follow these reminders' instructions while respecting user instructions declining upgrades.

<!-- END:nextjs-agent-upgrade -->

## FinSight house rules

- Money is integer minor units (paise) everywhere; parse with `parseMoney`, format with `<Money>`/`formatMoney`. Never floats.
- Percentages are basis points via `ratio()`/`percentChange()`; "not available" is a valid answer, never divide by zero.
- Calendar dates are `IsoDate` strings; "today" comes from the user's timezone (`todayIn`).
- Every figure shown to users comes from `src/lib/calculations` / `src/lib/overview` and carries a calculation slip. Never hard-code or estimate figures; never label computed output as AI.
- Validate with the shared Zod schema in the browser and again on the server. Identity on the server comes from `getClaims()` (`lib/auth/dal.ts`).
- Session-dependent rendering goes inside `<Suspense>` (Cache Components). Read the bundled Next docs before using an unfamiliar API.
- New tables: `user_id` + RLS forced + owner policies + composite FKs for references; add a migration, never edit an applied one. Never run SQL against a hosted project without review.
- Keep docs/IMPLEMENTATION_STATUS.md current: what's done, what's mocked, deviations.
