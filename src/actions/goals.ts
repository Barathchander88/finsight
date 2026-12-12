"use server";

/**
 * Savings goals: edit, archive/restore/pause, delete, and record
 * contributions or withdrawals. The database trigger keeps the goal's saved
 * amount and achieved status in step with its contributions, and refuses a
 * withdrawal that would take a goal below zero.
 * See src/actions/_shared.ts for the rules every action follows.
 */
import { getProfile } from "@/lib/auth/dal";
import { todayIn } from "@/lib/finance/dates";
import { type ActionResult, fieldErrors, uuidString } from "@/lib/validation/common";
import { contributionFormSchema } from "@/lib/validation/goals";
import { goalFormSchema } from "@/lib/validation/setup";
import { dbMessage, ok, revalidateLedger, withUser } from "./_shared";

const NOT_FOUND = { ok: false as const, error: "That goal doesn't exist." };
const GOAL_STATUSES = ["active", "paused", "archived"] as const;

async function userToday() {
  const profile = await getProfile();
  return todayIn(profile?.timezone ?? "Asia/Kolkata");
}

export async function updateGoalAction(id: unknown, input: unknown): Promise<ActionResult<{ id: string }>> {
  return withUser(async ({ supabase }) => {
    const idParsed = uuidString.safeParse(id);
    if (!idParsed.success) return NOT_FOUND;
    const parsed = goalFormSchema.safeParse(input);
    if (!parsed.success) return { ok: false, error: "Check the highlighted fields", fieldErrors: fieldErrors(parsed.error) };

    const { data: current } = await supabase
      .from("savings_goals")
      .select("current_amount_minor, status")
      .eq("id", idParsed.data)
      .maybeSingle();
    if (!current) return NOT_FOUND;
    // The saved amount is owned by contributions; only the plan changes here.
    const v = parsed.data;
    const saved = current.current_amount_minor as number;
    const status =
      current.status === "paused" || current.status === "archived"
        ? current.status
        : saved >= v.target_amount_minor
          ? "achieved"
          : "active";
    const { data, error } = await supabase
      .from("savings_goals")
      .update({
        name: v.name,
        category: v.category,
        target_amount_minor: v.target_amount_minor,
        target_date: v.target_date,
        priority: v.priority,
        status,
      })
      .eq("id", idParsed.data)
      .select("id")
      .maybeSingle();
    if (error) return { ok: false, error: dbMessage(error, "The goal couldn't be saved. Try again.") };
    if (!data) return NOT_FOUND;
    revalidateLedger();
    return ok("Goal updated", { id: data.id as string });
  });
}

/** active · paused · archived. Restoring re-derives achieved from the saved amount. */
export async function setGoalStatusAction(id: unknown, status: unknown): Promise<ActionResult> {
  return withUser(async ({ supabase }) => {
    const idParsed = uuidString.safeParse(id);
    const statusParsed = (GOAL_STATUSES as readonly unknown[]).includes(status) ? (status as (typeof GOAL_STATUSES)[number]) : null;
    if (!idParsed.success || !statusParsed) return NOT_FOUND;
    const { data: current } = await supabase
      .from("savings_goals")
      .select("current_amount_minor, target_amount_minor")
      .eq("id", idParsed.data)
      .maybeSingle();
    if (!current) return NOT_FOUND;
    const next =
      statusParsed === "active" && (current.current_amount_minor as number) >= (current.target_amount_minor as number)
        ? "achieved"
        : statusParsed;
    const { error } = await supabase.from("savings_goals").update({ status: next }).eq("id", idParsed.data);
    if (error) return { ok: false, error: dbMessage(error, "The goal couldn't be changed. Try again.") };
    revalidateLedger();
    return ok(statusParsed === "archived" ? "Goal archived" : statusParsed === "paused" ? "Goal paused" : "Goal restored");
  });
}

export async function deleteGoalWithHistoryAction(id: unknown): Promise<ActionResult> {
  return withUser(async ({ supabase }) => {
    const idParsed = uuidString.safeParse(id);
    if (!idParsed.success) return NOT_FOUND;
    const { error, count } = await supabase.from("savings_goals").delete({ count: "exact" }).eq("id", idParsed.data);
    if (error) return { ok: false, error: dbMessage(error, "The goal couldn't be deleted. Try again.") };
    if (!count) return NOT_FOUND;
    revalidateLedger();
    return ok("Goal and its contribution history deleted");
  });
}

export async function addContributionAction(input: unknown): Promise<ActionResult<{ id: string }>> {
  return withUser(async ({ user, supabase }) => {
    const parsed = contributionFormSchema.safeParse(input);
    if (!parsed.success) return { ok: false, error: "Check the highlighted fields", fieldErrors: fieldErrors(parsed.error) };
    const v = parsed.data;
    if (!uuidString.safeParse(v.goalId).success) return NOT_FOUND;
    if (v.date > (await userToday()))
      return { ok: false, error: "Use today or an earlier date.", fieldErrors: { date: "Use today or earlier" } };

    const { data, error } = await supabase
      .from("goal_contributions")
      .insert({
        user_id: user.id,
        goal_id: v.goalId,
        amount_minor: v.amountMinor,
        contribution_date: v.date,
        source_account_id: v.accountId,
        notes: v.notes,
      })
      .select("id")
      .single();
    if (error) {
      const message = dbMessage(error, "The contribution couldn't be saved. Try again.");
      return {
        ok: false,
        error: message,
        ...(error.code === "23514" ? { fieldErrors: { amount: "More than is saved in this goal" } } : {}),
      };
    }
    revalidateLedger();
    return ok(v.amountMinor < 0 ? "Withdrawal recorded" : "Contribution recorded", { id: data.id as string });
  });
}

export async function deleteContributionAction(id: unknown): Promise<ActionResult> {
  return withUser(async ({ supabase }) => {
    const idParsed = uuidString.safeParse(id);
    if (!idParsed.success) return { ok: false, error: "That entry doesn't exist." };
    const { error, count } = await supabase.from("goal_contributions").delete({ count: "exact" }).eq("id", idParsed.data);
    if (error) return { ok: false, error: dbMessage(error, "The entry couldn't be removed. Try again.") };
    if (!count) return { ok: false, error: "That entry doesn't exist." };
    revalidateLedger();
    return ok("Entry removed");
  });
}
