import "server-only";

import { cache } from "react";
import { requireOnboardedProfile } from "@/lib/auth/dal";
import {
  accountFromRow,
  budgetFromRow,
  categoryFromRow,
  contributionFromRow,
  goalFromRow,
  holdingFromRow,
  importBatchFromRow,
  incomeRecordFromRow,
  incomeSourceFromRow,
  liabilityFromRow,
  liabilityPaymentFromRow,
  notificationFromRow,
  occurrenceFromRow,
  type Profile,
  recurringRuleFromRow,
  transactionFromRow,
} from "@/lib/data/rows";
import { todayIn } from "@/lib/finance/dates";
import type { SupabaseClient } from "@supabase/supabase-js";
import { createClient } from "@/lib/supabase/server";
import type { Workspace } from "@/lib/workspace/types";

/**
 * Loads one signed-in user's workspace. Queries filter by user_id for index
 * use; Row Level Security enforces ownership regardless.
 *
 * The Data API caps a response at 1,000 rows, so the ledger is read in pages
 * until a short page comes back. Without this a busy account would silently
 * lose transactions from every total.
 */
const PAGE = 1000;
/** A hard stop so a runaway loop can never hang a render. 200k rows ≈ 50 years of heavy use. */
const MAX_LEDGER_ROWS = 200_000;

type Result<T> = { data: T[] | null; error: { message: string } | null };

function check<T>(label: string, result: Result<T>): T[] {
  if (result.error) throw new Error(`Could not load ${label}: ${result.error.message}`);
  return result.data ?? [];
}

async function loadLedger(userId: string, supabase: SupabaseClient): Promise<unknown[]> {
  const all: unknown[] = [];
  for (let from = 0; from < MAX_LEDGER_ROWS; from += PAGE) {
    const page = await supabase
      .from("transactions")
      .select("*")
      .eq("user_id", userId)
      .is("deleted_at", null)
      .order("transaction_date")
      .order("created_at")
      .order("id")
      .range(from, from + PAGE - 1);
    const rows = check("transactions", page);
    all.push(...rows);
    if (rows.length < PAGE) break;
  }
  return all;
}

/**
 * Everything one user owns, as the app's Workspace. Uses the signed-in
 * user's client by default; the scheduled notifier passes the service-role
 * client (it has no session) and only ever asks for one user's rows.
 */
export async function loadWorkspace(userId: string, profile: Profile, client?: SupabaseClient): Promise<Workspace> {
  const supabase = client ?? ((await createClient()) as unknown as SupabaseClient);
  const [
    ledger,
    accounts,
    categories,
    incomeSources,
    incomeRecords,
    rules,
    occurrences,
    budgets,
    goals,
    contributions,
    liabilities,
    liabilityPayments,
    holdings,
    importBatches,
    notifications,
  ] = await Promise.all([
    loadLedger(userId, supabase),
    supabase.from("financial_accounts").select("*").eq("user_id", userId).order("created_at"),
    supabase.from("categories").select("*").eq("user_id", userId).order("name"),
    supabase.from("income_sources").select("*").eq("user_id", userId).order("created_at"),
    supabase.from("income_records").select("*").eq("user_id", userId).order("expected_date", { ascending: false }).limit(1000),
    supabase.from("recurring_rules").select("*").eq("user_id", userId).order("next_due_date"),
    supabase.from("recurring_occurrences").select("*").eq("user_id", userId).order("scheduled_date", { ascending: false }).limit(1000),
    supabase.from("budgets").select("*").eq("user_id", userId).order("created_at"),
    supabase.from("savings_goals").select("*").eq("user_id", userId).order("created_at"),
    supabase.from("goal_contributions").select("*").eq("user_id", userId).order("contribution_date", { ascending: false }).limit(1000),
    supabase.from("liabilities").select("*").eq("user_id", userId).order("created_at"),
    supabase.from("liability_payments").select("*").eq("user_id", userId).order("payment_date", { ascending: false }).limit(1000),
    supabase.from("investment_holdings").select("*").eq("user_id", userId).order("created_at"),
    supabase.from("import_batches").select("*").eq("user_id", userId).order("created_at", { ascending: false }).limit(50),
    supabase.from("notifications").select("*").eq("user_id", userId).order("created_at", { ascending: false }).limit(50),
  ]);

  return {
    mode: "live",
    settings: {
      currency: profile.defaultCurrency,
      locale: profile.numberFormat,
      dateFormat: profile.dateFormat,
      timezone: profile.timezone,
      today: todayIn(profile.timezone),
      fiscalYearStartMonth: profile.fiscalYearStartMonth,
      defaultPeriod: profile.defaultPeriod,
    },
    user: { name: profile.fullName, email: profile.email },
    ai: {
      enabled: profile.aiEnabled,
      consentAt: profile.aiDataConsentAt,
      provider: profile.aiProvider,
      retention: profile.aiRetention,
    },
    notificationPrefs: profile.notificationPrefs,
    transactions: ledger.map(transactionFromRow),
    accounts: check("accounts", accounts).map(accountFromRow),
    categories: check("categories", categories).map(categoryFromRow),
    incomeSources: check("income sources", incomeSources).map(incomeSourceFromRow),
    incomeRecords: check("income records", incomeRecords).map(incomeRecordFromRow),
    rules: check("commitments", rules).map(recurringRuleFromRow),
    occurrences: check("scheduled payments", occurrences).map(occurrenceFromRow),
    budgets: check("budgets", budgets).map(budgetFromRow),
    goals: check("savings goals", goals).map(goalFromRow),
    contributions: check("goal contributions", contributions).map(contributionFromRow),
    liabilities: check("debts", liabilities).map(liabilityFromRow),
    liabilityPayments: check("debt payments", liabilityPayments).map(liabilityPaymentFromRow),
    holdings: check("investments", holdings).map(holdingFromRow),
    importBatches: check("imports", importBatches).map(importBatchFromRow),
    notifications: check("notifications", notifications).map(notificationFromRow),
  };
}

/** The signed-in, onboarded user's workspace. Cached per request. */
export const requireWorkspace = cache(async (): Promise<Workspace> => {
  const { user, profile } = await requireOnboardedProfile();
  return loadWorkspace(user.id, profile);
});
