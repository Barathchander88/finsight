# Backups and data recovery

## What is backed up

| Layer                 | How                                                                                                                                | Who restores                      |
| --------------------- | ---------------------------------------------------------------------------------------------------------------------------------- | --------------------------------- |
| Database              | Supabase daily backups (Pro plan: 7 days; add Point-in-Time Recovery for per-second restore)                                       | Project owner, from the dashboard |
| Before each migration | `supabase db dump --data-only -f backup-<date>.sql` and `supabase db dump -f schema-<date>.sql`, stored encrypted outside the repo | Project owner                     |
| Each user's own data  | Settings → Export my data (`GET /api/v1/me/export`, JSON) and Transactions → Export CSV                                            | The user                          |

No backups are written into this repository, and backup files must never be
committed: they hold personal financial data.

## Restore drill (quarterly)

1. Create a scratch Supabase project.
2. Restore the latest backup into it (dashboard → Database → Backups, or `psql < dump`).
3. Point a local build at it (`.env.local`) and sign in as a test user.
4. Check: account balances match the export taken at backup time; RLS still
   blocks another user's rows (`pnpm test` runs the policy tests in `tests/integration`).
5. Delete the scratch project.

## Deleting data

- A user can delete single records, undo an import, clear AI history, or
  delete their whole account from Settings. Account deletion removes every row
  through `on delete cascade` from `auth.users`.
- Soft-deleted transactions stay recoverable for audit until the account is deleted.
- Supabase backups keep deleted data until they age out (7 days by default).
  Say so in the privacy notice.
