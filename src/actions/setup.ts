"use server";

/**
 * Create and remove the records captured in onboarding and Quick add.
 * Every payload is re-validated here with the same schema the form used, and
 * every write runs under the caller's session, so Row Level Security and the
 * composite foreign keys enforce ownership in the database as well.
 */
import { revalidatePath } from "next/cache";
import { getProfile, getSessionUser } from "@/lib/auth/dal";
import { appUnlocked } from "@/lib/pin/server";
import { APP_LOCKED } from "./_shared";
import { todayIn } from "@/lib/finance/dates";
import { isSupabaseConfigured } from "@/lib/supabase/env";
import { createClient } from "@/lib/supabase/server";
import { type ActionResult, fieldErrors, uuidString } from "@/lib/validation/common";
import { accountFormSchema, commitmentFormSchema, goalFormSchema, incomeFormSchema } from "@/lib/validation/setup";
import type { z } from "zod";

type Table = "financial_accounts" | "income_sources" | "recurring_rules" | "savings_goals";

const PREVIEW_ERROR: { ok: false; error: string } = {
  ok: false,
  error: "This is a preview without a database. Connect Supabase to save records.",
};

const LABELS: Record<Table, string> = {
  financial_accounts: "Account",
  income_sources: "Income source",
  recurring_rules: "Commitment",
  savings_goals: "Goal",
};

function refresh() {
  revalidatePath("/overview");
  revalidatePath("/onboarding");
}

async function insert<S extends z.ZodType>(table: Table, schema: S, input: unknown): Promise<ActionResult<{ id: string }>> {
  if (!isSupabaseConfigured()) return PREVIEW_ERROR;
  const user = await getSessionUser();
  if (!user) return { ok: false, error: "Your session has ended. Sign in again." };

  const parsed = schema.safeParse(input);
  if (!parsed.success) return { ok: false, error: "Check the highlighted fields", fieldErrors: fieldErrors(parsed.error) };

  const supabase = await createClient();
  // Same app-lock rule as withUser: no writes while this phone's PIN lock is closed.
  if (!(await appUnlocked(user.id, supabase))) return APP_LOCKED;
  const { data, error } = await supabase
    .from(table)
    .insert({ ...(parsed.data as Record<string, unknown>), user_id: user.id })
    .select("id")
    .single();

  if (error) {
    if (error.code === "23503") return { ok: false, error: "The linked account no longer exists. Choose another." };
    if (error.code === "23514") return { ok: false, error: "Some values aren't allowed. Check the form and try again." };
    return { ok: false, error: `${LABELS[table]} couldn't be saved. Try again.` };
  }
  refresh();
  return { ok: true, data: { id: data.id as string }, message: `${LABELS[table]} added` };
}

async function remove(table: Table, id: unknown): Promise<ActionResult> {
  if (!isSupabaseConfigured()) return PREVIEW_ERROR;
  const user = await getSessionUser();
  if (!user) return { ok: false, error: "Your session has ended. Sign in again." };
  const parsed = uuidString.safeParse(id);
  if (!parsed.success) return { ok: false, error: "That item doesn't exist." };

  const supabase = await createClient();
  if (!(await appUnlocked(user.id, supabase))) return APP_LOCKED;
  const { error, count } = await supabase.from(table).delete({ count: "exact" }).eq("id", parsed.data);
  if (error) {
    if (error.code === "23503") {
      return { ok: false, error: "This account has transactions, so it can't be removed. Archive it instead." };
    }
    return { ok: false, error: `${LABELS[table]} couldn't be removed. Try again.` };
  }
  // RLS hides other users' rows, so a foreign id simply matches nothing.
  if (!count) return { ok: false, error: "That item doesn't exist." };
  refresh();
  return { ok: true, message: `${LABELS[table]} removed` };
}

export async function createAccountAction(input: unknown) {
  return insert("financial_accounts", accountFormSchema, input);
}
export async function deleteAccountRecordAction(id: string) {
  return remove("financial_accounts", id);
}
export async function createIncomeSourceAction(input: unknown) {
  return insert("income_sources", incomeFormSchema, input);
}
export async function deleteIncomeSourceAction(id: string) {
  return remove("income_sources", id);
}
export async function createCommitmentAction(input: unknown) {
  // A new commitment's next due date is today or later.
  const parsed = commitmentFormSchema.safeParse(input);
  if (parsed.success && isSupabaseConfigured()) {
    const profile = await getProfile();
    if (parsed.data.next_due_date < todayIn(profile?.timezone ?? "Asia/Kolkata")) {
      return { ok: false as const, error: "Check the highlighted fields", fieldErrors: { nextDueDate: "Choose today or a later date" } };
    }
  }
  return insert("recurring_rules", commitmentFormSchema, input);
}
export async function deleteCommitmentAction(id: string) {
  return remove("recurring_rules", id);
}
export async function createGoalAction(input: unknown) {
  return insert("savings_goals", goalFormSchema, input);
}
export async function deleteGoalAction(id: string) {
  return remove("savings_goals", id);
}
