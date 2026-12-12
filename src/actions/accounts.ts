"use server";

/**
 * Account maintenance: edit details, archive or restore, and correct a balance
 * to match the bank. See src/actions/_shared.ts for the rules every action follows.
 */
import { getProfile } from "@/lib/auth/dal";
import { todayIn } from "@/lib/finance/dates";
import { sumMinor } from "@/lib/finance/money";
import { balanceAdjustmentSchema } from "@/lib/validation/accounts";
import { type ActionResult, fieldErrors, uuidString } from "@/lib/validation/common";
import { accountFormSchema } from "@/lib/validation/setup";
import { dbMessage, ok, revalidateLedger, withUser } from "./_shared";

const NOT_FOUND = { ok: false as const, error: "That account doesn't exist." };

export async function updateAccountAction(id: unknown, input: unknown): Promise<ActionResult<{ id: string }>> {
  return withUser(async ({ supabase }) => {
    const idParsed = uuidString.safeParse(id);
    if (!idParsed.success) return NOT_FOUND;
    const parsed = accountFormSchema.safeParse(input);
    if (!parsed.success) return { ok: false, error: "Check the highlighted fields", fieldErrors: fieldErrors(parsed.error) };

    const { data: current } = await supabase.from("financial_accounts").select("account_nature").eq("id", idParsed.data).maybeSingle();
    if (!current) return NOT_FOUND;
    // Entries store a signed effect that depends on whether the account holds
    // money or is owed, so an account can't switch between the two.
    if (current.account_nature !== parsed.data.account_nature) {
      return {
        ok: false,
        error: "A card can't become a bank account (or the other way round). Add a new account instead.",
        fieldErrors: { type: "Keep a card as a card, a bank account as a bank account" },
      };
    }
    const { data, error } = await supabase
      .from("financial_accounts")
      .update(parsed.data)
      .eq("id", idParsed.data)
      .select("id")
      .maybeSingle();
    if (error) return { ok: false, error: dbMessage(error, "The account couldn't be saved. Try again.") };
    if (!data) return NOT_FOUND;
    revalidateLedger();
    return ok("Account updated", { id: data.id as string });
  });
}

export async function setAccountArchivedAction(id: unknown, archived: unknown): Promise<ActionResult> {
  return withUser(async ({ supabase }) => {
    const idParsed = uuidString.safeParse(id);
    if (!idParsed.success || typeof archived !== "boolean") return NOT_FOUND;
    const { data, error } = await supabase
      .from("financial_accounts")
      .update({ is_active: !archived })
      .eq("id", idParsed.data)
      .select("id")
      .maybeSingle();
    if (error) return { ok: false, error: dbMessage(error, "The account couldn't be changed. Try again.") };
    if (!data) return NOT_FOUND;
    revalidateLedger();
    return ok(archived ? "Account archived. Its history stays in your reports." : "Account restored");
  });
}

/**
 * Posts an adjustment entry so the account matches the balance the bank shows.
 * The current balance is recomputed here from the database, never taken from
 * the browser.
 */
export async function adjustBalanceAction(input: unknown): Promise<ActionResult<{ deltaMinor: number }>> {
  return withUser(async ({ user, supabase }) => {
    const parsed = balanceAdjustmentSchema.safeParse(input);
    if (!parsed.success) return { ok: false, error: "Check the highlighted fields", fieldErrors: fieldErrors(parsed.error) };
    const v = parsed.data;
    if (!uuidString.safeParse(v.accountId).success) return NOT_FOUND;
    const profile = await getProfile();
    if (v.date > todayIn(profile?.timezone ?? "Asia/Kolkata")) {
      return { ok: false, error: "Use today or an earlier date.", fieldErrors: { date: "Use today or earlier" } };
    }

    const { data: account } = await supabase
      .from("financial_accounts")
      .select("id, account_nature, opening_balance_minor, opening_balance_date")
      .eq("id", v.accountId)
      .maybeSingle();
    if (!account) return NOT_FOUND;
    if (v.date <= account.opening_balance_date) {
      return {
        ok: false,
        error: "Edit the opening balance instead: this date is on or before it.",
        fieldErrors: { date: "Choose a later date" },
      };
    }

    const deltas: number[] = [];
    for (let from = 0; ; from += 1000) {
      const { data, error } = await supabase
        .from("transactions")
        .select("account_delta_minor")
        .eq("account_id", v.accountId)
        .eq("status", "posted")
        .is("deleted_at", null)
        .gt("transaction_date", account.opening_balance_date)
        .lte("transaction_date", v.date)
        .order("id")
        .range(from, from + 999);
      if (error) return { ok: false, error: "The balance couldn't be checked. Try again." };
      for (const r of data) deltas.push(r.account_delta_minor as number);
      if (data.length < 1000 || from > 200_000) break;
    }
    const current = sumMinor([account.opening_balance_minor as number, ...deltas]);
    const delta = v.actualBalance - current;
    if (delta === 0) return ok("Already matches. Nothing to adjust.", { deltaMinor: 0 });

    const { error } = await supabase.from("transactions").insert({
      user_id: user.id,
      account_id: v.accountId,
      category_id: null,
      title: "Balance adjustment",
      transaction_type: "adjustment",
      amount_minor: Math.abs(delta),
      account_delta_minor: delta,
      transaction_date: v.date,
      status: "posted",
      notes: v.note || null,
      tags: [],
      source: "manual",
    });
    if (error) return { ok: false, error: dbMessage(error, "The adjustment couldn't be saved. Try again.") };
    revalidateLedger();
    return ok("Balance adjusted", { deltaMinor: delta });
  });
}
