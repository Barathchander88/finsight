import { NextResponse } from "next/server";
import { getSessionUser } from "@/lib/auth/dal";
import { createClient } from "@/lib/supabase/server";

/** Tables included in the export, each read through RLS as the signed-in user. */
const TABLES = [
  "profiles",
  "categories",
  "financial_accounts",
  "transactions",
  "income_sources",
  "recurring_rules",
  "recurring_occurrences",
  "budgets",
  "savings_goals",
  "goal_contributions",
  "liabilities",
  "investment_holdings",
  "monthly_snapshots",
  "notifications",
  "import_batches",
  "income_records",
  "liability_payments",
  "ai_conversations",
  "ai_messages",
] as const;

const PAGE = 1000;
/** Supabase caps one read at 1,000 rows, so large tables are read in pages. */
async function readAll(supabase: Awaited<ReturnType<typeof createClient>>, table: (typeof TABLES)[number], userId: string) {
  const rows: unknown[] = [];
  for (let from = 0; from < 500_000; from += PAGE) {
    const { data, error } = await supabase
      .from(table)
      .select("*")
      .eq("user_id", userId)
      .order("id")
      .range(from, from + PAGE - 1);
    if (error) return { data: null, error };
    rows.push(...data);
    if (data.length < PAGE) break;
  }
  return { data: rows, error: null };
}

/**
 * GET /api/v1/me/export — everything FinSight stores about the signed-in user,
 * as a JSON download (PRD data portability). Amounts stay in minor units with
 * their currency so nothing is lost to rounding. The export is audited.
 */
export async function GET() {
  const user = await getSessionUser();
  if (!user) {
    return NextResponse.json({ error: { code: "unauthenticated", message: "Sign in to continue" } }, { status: 401 });
  }

  const supabase = await createClient();
  const results = await Promise.all(TABLES.map((table) => readAll(supabase, table, user.id)));
  const failed = results.findIndex((r) => r.error);
  if (failed !== -1) {
    return NextResponse.json(
      { error: { code: "export_failed", message: `Could not read ${TABLES[failed]}. Try again.` } },
      { status: 500 },
    );
  }

  const exportedAt = new Date().toISOString();
  const body = {
    format: "finsight-export",
    version: 1,
    exported_at: exportedAt,
    note: "Money amounts are integers in minor units (paise for INR). Divide by 100 for rupees.",
    data: Object.fromEntries(TABLES.map((table, i) => [table, results[i]!.data ?? []])),
  };

  await supabase.from("audit_logs").insert({ user_id: user.id, entity_type: "export", entity_id: null, action: "export" });

  return new NextResponse(JSON.stringify(body, null, 2), {
    headers: {
      "content-type": "application/json; charset=utf-8",
      "content-disposition": `attachment; filename="finsight-export-${exportedAt.slice(0, 10)}.json"`,
      "cache-control": "no-store",
    },
  });
}
