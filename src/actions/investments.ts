"use server";

/**
 * Investment holdings: add, edit, update the value, delete. Values are what
 * the user enters; nothing is fetched from a market.
 * See src/actions/_shared.ts for the rules every action follows.
 */
import { getProfile } from "@/lib/auth/dal";
import { todayIn } from "@/lib/finance/dates";
import { type ActionResult, fieldErrors, uuidString } from "@/lib/validation/common";
import { holdingFormSchema, valuationFormSchema } from "@/lib/validation/investments";
import { dbMessage, ok, revalidateLedger, withUser } from "./_shared";

const NOT_FOUND = { ok: false as const, error: "That investment doesn't exist." };

async function userToday() {
  const profile = await getProfile();
  return todayIn(profile?.timezone ?? "Asia/Kolkata");
}

export async function saveHoldingAction(input: unknown, id?: unknown): Promise<ActionResult<{ id: string }>> {
  return withUser(async ({ user, supabase }) => {
    const parsed = holdingFormSchema.safeParse(input);
    if (!parsed.success) return { ok: false, error: "Check the highlighted fields", fieldErrors: fieldErrors(parsed.error) };
    const row = parsed.data;
    const today = await userToday();
    if (row.valuation_date && row.valuation_date > today)
      return { ok: false, error: "Use today or an earlier date.", fieldErrors: { valuationDate: "Use today or earlier" } };
    if (row.investment_date && row.investment_date > today)
      return { ok: false, error: "Use today or an earlier date.", fieldErrors: { investmentDate: "Use today or earlier" } };

    if (id !== undefined) {
      const idParsed = uuidString.safeParse(id);
      if (!idParsed.success) return NOT_FOUND;
      const { data, error } = await supabase.from("investment_holdings").update(row).eq("id", idParsed.data).select("id").maybeSingle();
      if (error) return { ok: false, error: dbMessage(error, "The investment couldn't be saved. Try again.") };
      if (!data) return NOT_FOUND;
      revalidateLedger();
      return ok("Investment updated", { id: data.id as string });
    }
    const { data, error } = await supabase
      .from("investment_holdings")
      .insert({ ...row, user_id: user.id })
      .select("id")
      .single();
    if (error) return { ok: false, error: dbMessage(error, "The investment couldn't be saved. Try again.") };
    revalidateLedger();
    return ok("Investment added", { id: data.id as string });
  });
}

export async function updateValuationAction(id: unknown, input: unknown): Promise<ActionResult> {
  return withUser(async ({ supabase }) => {
    const idParsed = uuidString.safeParse(id);
    if (!idParsed.success) return NOT_FOUND;
    const parsed = valuationFormSchema.safeParse(input);
    if (!parsed.success) return { ok: false, error: "Check the highlighted fields", fieldErrors: fieldErrors(parsed.error) };
    if (parsed.data.valuation_date > (await userToday())) {
      return { ok: false, error: "Use today or an earlier date.", fieldErrors: { valuationDate: "Use today or earlier" } };
    }
    const { data, error } = await supabase
      .from("investment_holdings")
      .update(parsed.data)
      .eq("id", idParsed.data)
      .select("id")
      .maybeSingle();
    if (error) return { ok: false, error: dbMessage(error, "The value couldn't be saved. Try again.") };
    if (!data) return NOT_FOUND;
    revalidateLedger();
    return ok("Value updated");
  });
}

export async function deleteHoldingAction(id: unknown): Promise<ActionResult> {
  return withUser(async ({ supabase }) => {
    const idParsed = uuidString.safeParse(id);
    if (!idParsed.success) return NOT_FOUND;
    const { error, count } = await supabase.from("investment_holdings").delete({ count: "exact" }).eq("id", idParsed.data);
    if (error) return { ok: false, error: dbMessage(error, "The investment couldn't be deleted. Try again.") };
    if (!count) return NOT_FOUND;
    revalidateLedger();
    return ok("Investment deleted");
  });
}
