/**
 * supabase/seed.sql produces the PRD §32 sample data: the same Overview
 * figures as the /preview page and tests/unit/overview.test.ts, read back
 * through the same row mappers the app uses.
 */
import { readFileSync } from "node:fs";
import { join } from "node:path";
import type { PGlite } from "@electric-sql/pglite";
import { beforeAll, describe, expect, it } from "vitest";
import {
  accountFromRow,
  goalFromRow,
  holdingFromRow,
  incomeSourceFromRow,
  ledgerEntryFromRow,
  liabilityFromRow,
  recurringRuleFromRow,
} from "@/lib/data/rows";
import type { IsoDate } from "@/lib/finance/dates";
import { resolvePeriod } from "@/lib/finance/periods";
import { buildOverview } from "@/lib/overview/build-overview";
import { createDatabase, createUser } from "../support/pg";

const DEMO = "dddddddd-dddd-4ddd-8ddd-dddddddddddd";
let db: PGlite;

// Rows as JSON, the way the Supabase Data API returns them.
async function rows(table: string): Promise<unknown[]> {
  const result = await db.query<{ r: unknown }>(`select to_jsonb(t) as r from public.${table} t where user_id = $1`, [DEMO]);
  return result.rows.map((row) => row.r);
}

beforeAll(async () => {
  db = await createDatabase();
  // The seed creates the auth user on a real local stack; here the test creates it first.
  await createUser(db, DEMO, "demo@finsight.local");
  const seed = readFileSync(join(process.cwd(), "supabase/seed.sql"), "utf8");
  await db.exec(seed);
  await db.exec(seed); // re-running replaces the data instead of duplicating it
}, 60_000);

describe("supabase/seed.sql", () => {
  it("produces the PRD §32 figures", async () => {
    const today = (await db.query<{ d: string }>(`select current_date::text as d`)).rows[0]!.d as IsoDate;
    const data = buildOverview({
      today,
      currency: "INR",
      period: resolvePeriod("this-month", today),
      accounts: (await rows("financial_accounts")).map(accountFromRow),
      entries: (await rows("transactions")).map(ledgerEntryFromRow),
      holdings: (await rows("investment_holdings")).map(holdingFromRow),
      liabilities: (await rows("liabilities")).map(liabilityFromRow),
      incomeSources: (await rows("income_sources")).map(incomeSourceFromRow),
      rules: (await rows("recurring_rules")).map(recurringRuleFromRow),
      goals: (await rows("savings_goals")).map(goalFromRow),
    });
    const kpi = (key: string) => data.kpis.find((k) => k.key === key)!.value;

    expect(data.counts).toMatchObject({ accounts: 4, incomeSources: 2, commitments: 4, goals: 1, postedEntries: 17 });
    expect(kpi("income")).toBe(3_300_000);
    expect(kpi("expenses")).toBe(1_620_000);
    expect(kpi("netSavings")).toBe(1_680_000);
    expect(data.netWorth.netWorthMinor).toBe(6_030_000);
  });

  it("marks the demo user as onboarded", async () => {
    const profile = (
      await db.query<{ onboarding_completed_at: string | null; full_name: string }>(
        `select onboarding_completed_at, full_name from public.profiles where user_id = $1`,
        [DEMO],
      )
    ).rows[0];
    expect(profile?.full_name).toBe("Demo User");
    expect(profile?.onboarding_completed_at).not.toBeNull();
  });
});
