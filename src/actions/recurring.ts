"use server";

/**
 * Bills & recurring: confirm or skip a scheduled payment through the
 * confirm_recurring_payment / skip_recurring_payment database functions, and
 * edit, pause, resume or cancel commitments. The next due date is computed
 * here from the stored schedule, never taken from the browser.
 * See src/actions/_shared.ts for the rules every action follows.
 */
import { getProfile } from "@/lib/auth/dal";
import { nextRuleDate } from "@/lib/calculations/advance";
import { recurringRuleFromRow } from "@/lib/data/rows";
import { todayIn } from "@/lib/finance/dates";
import { type ActionResult, fieldErrors, uuidString } from "@/lib/validation/common";
import { commitmentEditSchema, recurringPaymentSchema, recurringSkipSchema, ruleStatusSchema } from "@/lib/validation/recurring";
import { dbMessage, ok, revalidateLedger, withUser } from "./_shared";

const NOT_FOUND = { ok: false as const, error: "That commitment doesn't exist." };
const NOT_NEXT = {
  ok: false as const,
  error: "Settle the earliest due payment first. The schedule moves on one payment at a time.",
};

type Supabase = Parameters<Parameters<typeof withUser>[0]>[0]["supabase"];

async function loadRule(supabase: Supabase, id: string) {
  const { data } = await supabase.from("recurring_rules").select("*").eq("id", id).maybeSingle();
  return data ? recurringRuleFromRow(data) : null;
}

export async function confirmRecurringAction(input: unknown): Promise<ActionResult<{ id: string }>> {
  return withUser(async ({ supabase }) => {
    const parsed = recurringPaymentSchema.safeParse(input);
    if (!parsed.success) return { ok: false, error: "Check the highlighted fields", fieldErrors: fieldErrors(parsed.error) };
    const v = parsed.data;
    if (!uuidString.safeParse(v.ruleId).success) return NOT_FOUND;
    if (!uuidString.safeParse(v.accountId).success)
      return { ok: false, error: "Choose an account you own.", fieldErrors: { accountId: "Choose an account" } };
    const profile = await getProfile();
    if (v.paidDate > todayIn(profile?.timezone ?? "Asia/Kolkata")) {
      return { ok: false, error: "A payment can't be dated in the future.", fieldErrors: { paidDate: "Use today or earlier" } };
    }
    const rule = await loadRule(supabase, v.ruleId);
    if (!rule) return NOT_FOUND;
    if (rule.status !== "active") return { ok: false, error: "Resume this commitment before recording a payment." };
    if (v.scheduledDate !== rule.nextDueDate) return NOT_NEXT;
    const next = nextRuleDate(rule, v.scheduledDate);

    const { data, error } = await supabase.rpc("confirm_recurring_payment", {
      p_rule: rule.id,
      p_scheduled_date: v.scheduledDate,
      p_amount_minor: v.amount,
      p_paid_date: v.paidDate,
      p_account: v.accountId,
      p_next_due: next,
    });
    if (error) return { ok: false, error: dbMessage(error, "The payment couldn't be recorded. Try again.") };
    revalidateLedger();
    return ok(next ? "Marked as paid" : "Marked as paid. That was the last payment, so the commitment has ended.", { id: data as string });
  });
}

export async function skipRecurringAction(input: unknown): Promise<ActionResult> {
  return withUser(async ({ supabase }) => {
    const parsed = recurringSkipSchema.safeParse(input);
    if (!parsed.success) return { ok: false, error: "Check the highlighted fields", fieldErrors: fieldErrors(parsed.error) };
    const v = parsed.data;
    if (!uuidString.safeParse(v.ruleId).success) return NOT_FOUND;
    const rule = await loadRule(supabase, v.ruleId);
    if (!rule) return NOT_FOUND;
    if (rule.status !== "active") return { ok: false, error: "Resume this commitment first." };
    if (v.scheduledDate !== rule.nextDueDate) return NOT_NEXT;
    const next = nextRuleDate(rule, v.scheduledDate);
    const { error } = await supabase.rpc("skip_recurring_payment", {
      p_rule: rule.id,
      p_scheduled_date: v.scheduledDate,
      p_next_due: next,
    });
    if (error) return { ok: false, error: dbMessage(error, "The payment couldn't be skipped. Try again.") };
    revalidateLedger();
    return ok(next ? "Skipped. Nothing was recorded for this one." : "Skipped. That was the last payment, so the commitment has ended.");
  });
}

export async function setRuleStatusAction(id: unknown, status: unknown): Promise<ActionResult> {
  return withUser(async ({ supabase }) => {
    const idParsed = uuidString.safeParse(id);
    const statusParsed = ruleStatusSchema.safeParse(status);
    if (!idParsed.success || !statusParsed.success) return NOT_FOUND;
    const { data, error } = await supabase
      .from("recurring_rules")
      .update({ status: statusParsed.data })
      .eq("id", idParsed.data)
      .select("id")
      .maybeSingle();
    if (error) return { ok: false, error: dbMessage(error, "The commitment couldn't be changed. Try again.") };
    if (!data) return NOT_FOUND;
    revalidateLedger();
    return ok(
      statusParsed.data === "active"
        ? "Commitment resumed"
        : statusParsed.data === "paused"
          ? "Paused. No reminders until you resume it."
          : "Cancelled. Past payments stay in your history.",
    );
  });
}

export async function updateCommitmentAction(id: unknown, input: unknown): Promise<ActionResult<{ id: string }>> {
  return withUser(async ({ supabase }) => {
    const idParsed = uuidString.safeParse(id);
    if (!idParsed.success) return NOT_FOUND;
    const parsed = commitmentEditSchema.safeParse(input);
    if (!parsed.success) return { ok: false, error: "Check the highlighted fields", fieldErrors: fieldErrors(parsed.error) };
    const v = parsed.data;
    if (v.category_id && !uuidString.safeParse(v.category_id).success)
      return { ok: false, error: "Choose a category you own.", fieldErrors: { categoryId: "Choose a category" } };
    if (v.account_id && !uuidString.safeParse(v.account_id).success)
      return { ok: false, error: "Choose an account you own.", fieldErrors: { accountId: "Choose an account" } };
    // No past due date, unless the edit keeps the one already stored (an overdue bill).
    const profile = await getProfile();
    if (v.next_due_date < todayIn(profile?.timezone ?? "Asia/Kolkata")) {
      const { data: current } = await supabase.from("recurring_rules").select("next_due_date").eq("id", idParsed.data).maybeSingle();
      if (current?.next_due_date !== v.next_due_date)
        return { ok: false, error: "Check the highlighted fields", fieldErrors: { nextDueDate: "Choose today or a later date" } };
    }
    const { data, error } = await supabase.from("recurring_rules").update(v).eq("id", idParsed.data).select("id").maybeSingle();
    if (error) return { ok: false, error: dbMessage(error, "The commitment couldn't be saved. Try again.") };
    if (!data) return NOT_FOUND;
    revalidateLedger();
    return ok("Commitment updated", { id: data.id as string });
  });
}
