"use server";

/**
 * Debts: add, edit, delete, and record a payment. A payment goes through the
 * record_debt_payment database function, which in one transaction posts the
 * principal as a transfer out of the paying account (it reduces the debt, it
 * is not spending), posts interest and fees as an expense, records the split
 * and lowers the outstanding balance. Card-linked debts are paid by a
 * transfer to the card account instead.
 * See src/actions/_shared.ts for the rules every action follows.
 */
import { getProfile } from "@/lib/auth/dal";
import { addMonths, type IsoDate, todayIn } from "@/lib/finance/dates";
import { type ActionResult, fieldErrors, uuidString } from "@/lib/validation/common";
import { debtPaymentSchema, liabilityFormSchema } from "@/lib/validation/debts";
import { dbMessage, ok, revalidateLedger, withUser } from "./_shared";

const NOT_FOUND = { ok: false as const, error: "That debt doesn't exist." };

export async function saveLiabilityAction(input: unknown, id?: unknown): Promise<ActionResult<{ id: string }>> {
  return withUser(async ({ user, supabase }) => {
    const parsed = liabilityFormSchema.safeParse(input);
    if (!parsed.success) return { ok: false, error: "Check the highlighted fields", fieldErrors: fieldErrors(parsed.error) };
    const row = parsed.data;

    // A due date is in the future. An edit may keep a date that has since
    // passed (an overdue debt), but can't move it into the past.
    if (row.next_due_date) {
      const profile = await getProfile();
      const today = todayIn(profile?.timezone ?? "Asia/Kolkata");
      if (row.next_due_date < today) {
        let unchanged = false;
        if (id !== undefined && uuidString.safeParse(id).success) {
          const { data: current } = await supabase
            .from("liabilities")
            .select("next_due_date")
            .eq("id", id as string)
            .maybeSingle();
          unchanged = current?.next_due_date === row.next_due_date;
        }
        if (!unchanged) {
          return { ok: false, error: "Check the highlighted fields", fieldErrors: { nextDueDate: "Choose today or a later date" } };
        }
      }
    }

    if (row.linked_account_id) {
      const { data: account } = await supabase
        .from("financial_accounts")
        .select("account_nature")
        .eq("id", row.linked_account_id)
        .maybeSingle();
      if (!account || account.account_nature !== "liability") {
        return {
          ok: false,
          error: "Link a credit-card account you own.",
          fieldErrors: { linkedAccountId: "Choose a credit-card account" },
        };
      }
    }

    if (id !== undefined) {
      const idParsed = uuidString.safeParse(id);
      if (!idParsed.success) return NOT_FOUND;
      const { data, error } = await supabase.from("liabilities").update(row).eq("id", idParsed.data).select("id").maybeSingle();
      if (error) return { ok: false, error: dbMessage(error, "The debt couldn't be saved. Try again.") };
      if (!data) return NOT_FOUND;
      revalidateLedger();
      return ok("Debt updated", { id: data.id as string });
    }
    const { data, error } = await supabase
      .from("liabilities")
      .insert({ ...row, user_id: user.id })
      .select("id")
      .single();
    if (error) return { ok: false, error: dbMessage(error, "The debt couldn't be saved. Try again.") };
    revalidateLedger();
    return ok("Debt added", { id: data.id as string });
  });
}

export async function deleteLiabilityAction(id: unknown): Promise<ActionResult> {
  return withUser(async ({ supabase }) => {
    const idParsed = uuidString.safeParse(id);
    if (!idParsed.success) return NOT_FOUND;
    const { error, count } = await supabase.from("liabilities").delete({ count: "exact" }).eq("id", idParsed.data);
    if (error) return { ok: false, error: dbMessage(error, "The debt couldn't be deleted. Try again.") };
    if (!count) return NOT_FOUND;
    revalidateLedger();
    return ok("Debt deleted. Payments already posted stay in your transactions.");
  });
}

export async function recordDebtPaymentAction(input: unknown): Promise<ActionResult<{ id: string }>> {
  return withUser(async ({ supabase }) => {
    const parsed = debtPaymentSchema.safeParse(input);
    if (!parsed.success) return { ok: false, error: "Check the highlighted fields", fieldErrors: fieldErrors(parsed.error) };
    const v = parsed.data;
    if (!uuidString.safeParse(v.liabilityId).success) return NOT_FOUND;
    if (!uuidString.safeParse(v.accountId).success)
      return { ok: false, error: "Choose the account you paid from.", fieldErrors: { accountId: "Choose an account" } };
    const profile = await getProfile();
    if (v.date > todayIn(profile?.timezone ?? "Asia/Kolkata")) {
      return { ok: false, error: "Use today or an earlier date.", fieldErrors: { date: "Use today or earlier" } };
    }

    const { data, error } = await supabase.rpc("record_debt_payment", {
      p_liability: v.liabilityId,
      p_date: v.date,
      p_principal_minor: v.principalMinor,
      p_interest_minor: v.interestMinor,
      p_fees_minor: v.feesMinor,
      p_account: v.accountId,
      p_charges_category: v.chargesCategoryId,
      p_notes: v.notes,
    });
    if (error) {
      const message = dbMessage(error, "The payment couldn't be recorded. Try again.");
      return {
        ok: false,
        error: message,
        ...(/outstanding/i.test(message) ? { fieldErrors: { principal: "More than is outstanding" } } : {}),
      };
    }
    // A payment on or after the due date covers that instalment: move the due
    // date on by whole months until it is after the payment. Best effort: the
    // payment itself is already recorded.
    const { data: debt } = await supabase.from("liabilities").select("next_due_date").eq("id", v.liabilityId).maybeSingle();
    const due = debt?.next_due_date as IsoDate | null | undefined;
    if (due && due <= v.date) {
      let next = due;
      for (let i = 0; i < 120 && next <= v.date; i++) next = addMonths(due, i + 1);
      await supabase.from("liabilities").update({ next_due_date: next }).eq("id", v.liabilityId);
    }
    revalidateLedger();
    return ok("Payment recorded", { id: String(data) });
  });
}
