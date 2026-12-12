/**
 * public.reset_my_data: wipes the caller's records in one transaction, puts
 * the default categories back, restarts onboarding, and never touches
 * anyone else's rows.
 */
import { readFileSync } from "node:fs";
import { join } from "node:path";
import type { PGlite } from "@electric-sql/pglite";
import { beforeAll, describe, expect, it } from "vitest";
import { asAnon, asUser, createDatabase, createUser } from "../support/pg";

const DEMO = "dddddddd-dddd-4ddd-8ddd-dddddddddddd";
const OTHER = "0e0e0e0e-0e0e-4e0e-8e0e-0e0e0e0e0e0e";
const WIPED = [
  "financial_accounts",
  "transactions",
  "income_sources",
  "income_records",
  "recurring_rules",
  "recurring_occurrences",
  "budgets",
  "savings_goals",
  "goal_contributions",
  "liabilities",
  "liability_payments",
  "investment_holdings",
  "import_batches",
  "notifications",
  "monthly_snapshots",
];
let db: PGlite;

async function count(table: string, user: string): Promise<number> {
  const r = await db.query<{ n: number }>(`select count(*)::int as n from public.${table} where user_id = $1`, [user]);
  return r.rows[0]!.n;
}

beforeAll(async () => {
  db = await createDatabase();
  await createUser(db, DEMO, "demo@finsight.local");
  await db.exec(readFileSync(join(process.cwd(), "supabase/seed.sql"), "utf8"));
  // A second user with a record of their own, which must survive DEMO's reset.
  await createUser(db, OTHER, "other@finsight.local");
  await db.query(
    `insert into public.financial_accounts (user_id, account_name, account_type, account_nature, opening_balance_minor, opening_balance_date)
     values ($1, 'Other bank', 'savings', 'asset', 100000, current_date)`,
    [OTHER],
  );
}, 60_000);

describe("reset_my_data", () => {
  it("is refused for signed-out visitors and without the word RESET", async () => {
    await expect(asAnon(db, () => db.query(`select public.reset_my_data('RESET')`))).rejects.toThrow(/permission denied/);
    await expect(asUser(db, DEMO, () => db.query(`select public.reset_my_data('reset')`))).rejects.toThrow(/Type RESET/);
    expect(await count("transactions", DEMO)).toBeGreaterThan(0);
  });

  it("wipes the caller's records and keeps everything else", async () => {
    const before = await count("transactions", DEMO);
    expect(before).toBeGreaterThan(0);
    const auditBefore = await count("audit_logs", DEMO);

    await asUser(db, DEMO, () => db.query(`select public.reset_my_data('RESET')`));

    for (const t of WIPED) expect(await count(t, DEMO), t).toBe(0);
    // Default categories are back: 7 groups + 22 sub-categories + 9 income.
    expect(await count("categories", DEMO)).toBe(38);
    const profile = (
      await db.query<{ onboarding_step: number; onboarding_completed_at: string | null; full_name: string }>(
        `select onboarding_step, onboarding_completed_at, full_name from public.profiles where user_id = $1`,
        [DEMO],
      )
    ).rows[0]!;
    expect(profile).toMatchObject({ onboarding_step: 1, onboarding_completed_at: null, full_name: "Demo User" });
    // Earlier history kept, the wipe's own per-row entries replaced by one reset entry.
    const resets = await db.query(
      `select 1 from public.audit_logs where user_id = $1 and entity_type = 'workspace' and 'reset' = any (changed_fields)`,
      [DEMO],
    );
    expect(resets.rows).toHaveLength(1);
    expect(await count("audit_logs", DEMO)).toBe(auditBefore + 1);
    // The other user is untouched.
    expect(await count("financial_accounts", OTHER)).toBe(1);
  });

  it("can run again on an empty workspace", async () => {
    await asUser(db, DEMO, () => db.query(`select public.reset_my_data('RESET')`));
    expect(await count("categories", DEMO)).toBe(38);
  });
});
