"use server";

/**
 * Budgets: create, edit and delete. Spending against a budget is always
 * computed from the ledger, so a budget row stores only its plan.
 * See src/actions/_shared.ts for the rules every action follows.
 */
import { budgetFormSchema } from "@/lib/validation/budgets";
import { type ActionResult, fieldErrors, uuidString } from "@/lib/validation/common";
import { dbMessage, ok, revalidateLedger, withUser } from "./_shared";

const NOT_FOUND = { ok: false as const, error: "That budget doesn't exist." };

export async function saveBudgetAction(input: unknown, id?: unknown): Promise<ActionResult<{ id: string }>> {
  return withUser(async ({ user, supabase }) => {
    const parsed = budgetFormSchema.safeParse(input);
    if (!parsed.success) return { ok: false, error: "Check the highlighted fields", fieldErrors: fieldErrors(parsed.error) };
    const v = parsed.data;
    if (v.category_id) {
      if (!uuidString.safeParse(v.category_id).success)
        return { ok: false, error: "Choose a category you own.", fieldErrors: { categoryId: "Choose a category" } };
      const { data: category } = await supabase.from("categories").select("category_type").eq("id", v.category_id).maybeSingle();
      if (!category || category.category_type !== "expense") {
        return { ok: false, error: "Budgets cover spending categories.", fieldErrors: { categoryId: "Choose a spending category" } };
      }
    }

    if (id !== undefined) {
      const idParsed = uuidString.safeParse(id);
      if (!idParsed.success) return NOT_FOUND;
      const { data, error } = await supabase.from("budgets").update(v).eq("id", idParsed.data).select("id").maybeSingle();
      if (error) return { ok: false, error: dbMessage(error, "The budget couldn't be saved. Try again.") };
      if (!data) return NOT_FOUND;
      revalidateLedger();
      return ok("Budget updated", { id: data.id as string });
    }

    const { data, error } = await supabase
      .from("budgets")
      .insert({ ...v, user_id: user.id })
      .select("id")
      .single();
    if (error) return { ok: false, error: dbMessage(error, "The budget couldn't be saved. Try again.") };
    revalidateLedger();
    return ok("Budget added", { id: data.id as string });
  });
}

export async function deleteBudgetAction(id: unknown): Promise<ActionResult> {
  return withUser(async ({ supabase }) => {
    const idParsed = uuidString.safeParse(id);
    if (!idParsed.success) return NOT_FOUND;
    const { error, count } = await supabase.from("budgets").delete({ count: "exact" }).eq("id", idParsed.data);
    if (error) return { ok: false, error: dbMessage(error, "The budget couldn't be deleted. Try again.") };
    if (!count) return NOT_FOUND;
    revalidateLedger();
    return ok("Budget deleted. Your transactions are unchanged.");
  });
}
