import "server-only";

import {
  type Account,
  type AppNotification,
  type Goal,
  type IncomeSource,
  type RecurringRule,
  accountFromRow,
  categoryFromRow,
  goalFromRow,
  holdingFromRow,
  incomeSourceFromRow,
  ledgerEntryFromRow,
  liabilityFromRow,
  notificationFromRow,
  recurringRuleFromRow,
} from "@/lib/data/rows";
import type { HoldingInput, LedgerEntryInput, LiabilityInput } from "@/lib/calculations/types";
import type { AccountOption, CategoryOptions } from "@/components/forms/picker-types";
import { createClient } from "@/lib/supabase/server";

/**
 * Loads one user's records for the calculation engine. Queries filter by
 * user_id for clarity and index use; Row Level Security enforces it anyway.
 */
export interface UserRecords {
  accounts: Account[];
  entries: LedgerEntryInput[];
  holdings: HoldingInput[];
  liabilities: LiabilityInput[];
  incomeSources: IncomeSource[];
  rules: RecurringRule[];
  goals: Goal[];
  budgetsConfigured: number;
}

function check<T>(label: string, result: { data: T | null; error: { message: string } | null }): T {
  if (result.error) throw new Error(`Could not load ${label}: ${result.error.message}`);
  return result.data as T;
}

export async function loadUserRecords(userId: string): Promise<UserRecords> {
  const supabase = await createClient();
  const [accounts, entries, holdings, liabilities, incomeSources, rules, goals, budgets] = await Promise.all([
    supabase.from("financial_accounts").select("*").eq("user_id", userId).order("created_at"),
    supabase.from("transactions").select("*").eq("user_id", userId).is("deleted_at", null).order("transaction_date"),
    supabase.from("investment_holdings").select("*").eq("user_id", userId),
    supabase.from("liabilities").select("*").eq("user_id", userId),
    supabase.from("income_sources").select("*").eq("user_id", userId).order("created_at"),
    supabase.from("recurring_rules").select("*").eq("user_id", userId).order("next_due_date"),
    supabase.from("savings_goals").select("*").eq("user_id", userId).neq("status", "archived").order("created_at"),
    supabase.from("budgets").select("id", { count: "exact", head: true }).eq("user_id", userId),
  ]);

  return {
    accounts: check("accounts", accounts).map(accountFromRow),
    entries: check("transactions", entries).map(ledgerEntryFromRow),
    holdings: check("investments", holdings).map(holdingFromRow),
    liabilities: check("debts", liabilities).map(liabilityFromRow),
    incomeSources: check("income sources", incomeSources).map(incomeSourceFromRow),
    rules: check("commitments", rules).map(recurringRuleFromRow),
    goals: check("savings goals", goals).map(goalFromRow),
    budgetsConfigured: budgets.count ?? 0,
  };
}

export async function loadNotifications(userId: string): Promise<AppNotification[]> {
  const supabase = await createClient();
  const result = await supabase.from("notifications").select("*").eq("user_id", userId).order("created_at", { ascending: false }).limit(20);
  return check("notifications", result).map(notificationFromRow);
}

/** Accounts for pickers (Quick add). */
export async function loadAccountOptions(userId: string): Promise<AccountOption[]> {
  const supabase = await createClient();
  const result = await supabase
    .from("financial_accounts")
    .select("id, account_name, account_nature, account_type, is_active")
    .eq("user_id", userId)
    .eq("is_active", true)
    .order("created_at");
  return check("accounts", result).map((r) => ({
    id: r.id as string,
    name: r.account_name as string,
    nature: r.account_nature as "asset" | "liability",
    type: r.account_type as string,
    isActive: r.is_active as boolean,
  }));
}

/** Active categories grouped under their parents, for pickers. */
export async function loadCategoryOptions(userId: string): Promise<CategoryOptions> {
  const supabase = await createClient();
  const result = await supabase.from("categories").select("*").eq("user_id", userId).eq("is_archived", false).order("name");
  const all = check("categories", result).map(categoryFromRow);
  const group = (type: "expense" | "income") =>
    all
      .filter((c) => c.type === type && !c.parentId)
      .map((p) => ({
        id: p.id,
        name: p.name,
        colour: p.colour,
        children: all.filter((c) => c.parentId === p.id).map((c) => ({ id: c.id, name: c.name })),
      }));
  return { expense: group("expense"), income: group("income") };
}
