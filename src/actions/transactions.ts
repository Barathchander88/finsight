"use server";

/**
 * Ledger writes: transactions, transfers, bulk edits and categories.
 * See src/actions/_shared.ts for the rules every action follows.
 */
import { getProfile } from "@/lib/auth/dal";
import { todayIn } from "@/lib/finance/dates";
import { type ActionResult, fieldErrors, uuidString } from "@/lib/validation/common";
import { categoryFormSchema, idListSchema, transactionFormSchema, transferFormSchema } from "@/lib/validation/ledger";
import { dbMessage, ok, revalidateLedger, withUser } from "./_shared";

async function userToday() {
  const profile = await getProfile();
  return todayIn(profile?.timezone ?? "Asia/Kolkata");
}

const FUTURE_POSTED = {
  ok: false as const,
  error: "A posted transaction can't be dated in the future. Mark it pending or change the date.",
  fieldErrors: { date: "Mark it pending or choose today or earlier" },
};

export async function saveTransactionAction(input: unknown, id?: string): Promise<ActionResult<{ id: string }>> {
  return withUser(async ({ user, supabase }) => {
    const parsed = transactionFormSchema.safeParse(input);
    if (!parsed.success) return { ok: false, error: "Check the highlighted fields", fieldErrors: fieldErrors(parsed.error) };
    const v = parsed.data;
    if (v.status === "posted" && v.date > (await userToday())) return FUTURE_POSTED;
    if (id !== undefined && !uuidString.safeParse(id).success) return { ok: false, error: "That transaction doesn't exist." };

    const { data: account, error: accountError } = await supabase
      .from("financial_accounts")
      .select("account_nature, is_active")
      .eq("id", v.accountId)
      .maybeSingle();
    if (accountError || !account)
      return { ok: false, error: "Choose an account you own.", fieldErrors: { accountId: "Choose an account" } };
    const delta = account.account_nature === "asset" ? v.direction * v.amountMinor : -v.direction * v.amountMinor;

    const row = {
      account_id: v.accountId,
      category_id: v.categoryId,
      title: v.title,
      transaction_type: v.type,
      amount_minor: v.amountMinor,
      account_delta_minor: delta,
      transaction_date: v.date,
      status: v.status,
      payment_method: v.paymentMethod,
      notes: v.notes,
      tags: v.tags,
      external_reference: v.reference,
    };

    if (id) {
      // Transfers are edited as a pair (editTransferAction), never one leg at a time.
      const { data, error } = await supabase
        .from("transactions")
        .update(row)
        .eq("id", id)
        .is("deleted_at", null)
        .neq("transaction_type", "transfer")
        .select("id")
        .maybeSingle();
      if (error) return { ok: false, error: dbMessage(error, "The transaction couldn't be saved. Try again.") };
      if (!data) return { ok: false, error: "That transaction doesn't exist or can't be edited here." };
      revalidateLedger();
      return ok("Transaction updated", { id: data.id as string });
    }

    const { data, error } = await supabase
      .from("transactions")
      .insert({ ...row, user_id: user.id, source: "manual" })
      .select("id")
      .single();
    if (error) return { ok: false, error: dbMessage(error, "The transaction couldn't be saved. Try again.") };
    revalidateLedger();
    return ok(v.status === "pending" ? "Saved as pending" : "Transaction added", { id: data.id as string });
  });
}

export async function saveTransferAction(input: unknown, groupId?: string): Promise<ActionResult<{ id: string }>> {
  return withUser(async ({ supabase }) => {
    const parsed = transferFormSchema.safeParse(input);
    if (!parsed.success) return { ok: false, error: "Check the highlighted fields", fieldErrors: fieldErrors(parsed.error) };
    const v = parsed.data;
    if (v.status === "posted" && v.date > (await userToday())) return FUTURE_POSTED;
    if (groupId !== undefined && !uuidString.safeParse(groupId).success) return { ok: false, error: "That transfer doesn't exist." };

    const args = {
      p_from_account: v.fromAccountId,
      p_to_account: v.toAccountId,
      p_amount_minor: v.amountMinor,
      p_date: v.date,
      p_title: v.title,
      p_status: v.status,
      p_notes: v.notes,
      p_tags: [],
    };
    const { data, error } = groupId
      ? await supabase.rpc("replace_transfer", { p_group: groupId, ...args })
      : await supabase.rpc("create_transfer", args);
    if (error) return { ok: false, error: dbMessage(error, "The transfer couldn't be saved. Try again.") };
    revalidateLedger();
    return ok(groupId ? "Transfer updated" : "Transfer recorded", { id: data as string });
  });
}

/** Soft-deletes transactions. A transfer leg takes its partner with it. */
export async function deleteTransactionsAction(ids: unknown): Promise<ActionResult<{ count: number }>> {
  return withUser(async ({ supabase }) => {
    const parsed = idListSchema.safeParse(ids);
    if (!parsed.success) return { ok: false, error: parsed.error.issues[0]?.message ?? "Select transactions" };

    const { data: rows, error: readError } = await supabase
      .from("transactions")
      .select("id, transaction_type, transfer_group_id")
      .in("id", parsed.data)
      .is("deleted_at", null);
    if (readError) return { ok: false, error: dbMessage(readError, "Couldn't delete. Try again.") };
    if (!rows?.length) return { ok: false, error: "Those transactions don't exist." };

    const groups = [
      ...new Set(rows.filter((r) => r.transaction_type === "transfer" && r.transfer_group_id).map((r) => r.transfer_group_id as string)),
    ];
    const singles = rows.filter((r) => !(r.transaction_type === "transfer" && r.transfer_group_id)).map((r) => r.id as string);

    for (const g of groups) {
      // Single-leg transfers (debt principal) are retired directly.
      const { error } = await supabase.rpc("delete_transfer", { p_group: g });
      if (error) return { ok: false, error: dbMessage(error, "A transfer couldn't be deleted. Try again.") };
    }
    if (singles.length) {
      const { error } = await supabase
        .from("transactions")
        .update({ deleted_at: new Date().toISOString() })
        .in("id", singles)
        .is("deleted_at", null);
      if (error) return { ok: false, error: dbMessage(error, "Couldn't delete. Try again.") };
    }
    revalidateLedger();
    const count = singles.length + groups.length;
    return ok(`${count} ${count === 1 ? "entry" : "entries"} deleted`, { count });
  });
}

export async function setTransactionStatusAction(ids: unknown, status: unknown): Promise<ActionResult> {
  return withUser(async ({ supabase }) => {
    const parsed = idListSchema.safeParse(ids);
    if (!parsed.success || (status !== "posted" && status !== "pending")) return { ok: false, error: "Select transactions and a status." };
    if (status === "posted") {
      const today = await userToday();
      const { count } = await supabase
        .from("transactions")
        .select("id", { count: "exact", head: true })
        .in("id", parsed.data)
        .gt("transaction_date", today);
      if (count) return { ok: false, error: `${count} of these are dated in the future. Change their dates before posting them.` };
    }
    const { data: rows } = await supabase
      .from("transactions")
      .select("transfer_group_id")
      .in("id", parsed.data)
      .not("transfer_group_id", "is", null);
    const groups = [...new Set((rows ?? []).map((r) => r.transfer_group_id as string))];
    const { error } = await supabase.from("transactions").update({ status }).in("id", parsed.data).is("deleted_at", null);
    if (error) return { ok: false, error: dbMessage(error, "Couldn't change the status. Try again.") };
    if (groups.length) {
      // Keep both legs of a transfer in step.
      await supabase.from("transactions").update({ status }).in("transfer_group_id", groups).is("deleted_at", null);
    }
    revalidateLedger();
    return ok(status === "posted" ? "Marked as posted" : "Marked as pending");
  });
}

export async function recategoriseAction(ids: unknown, categoryId: unknown): Promise<ActionResult> {
  return withUser(async ({ supabase }) => {
    const parsed = idListSchema.safeParse(ids);
    const cat = categoryId === null || categoryId === "none" ? { success: true as const, data: null } : uuidString.safeParse(categoryId);
    if (!parsed.success || !cat.success) return { ok: false, error: "Select transactions and a category." };
    const { error } = await supabase
      .from("transactions")
      .update({ category_id: cat.data })
      .in("id", parsed.data)
      .in("transaction_type", ["income", "expense", "refund"])
      .is("deleted_at", null);
    if (error) return { ok: false, error: dbMessage(error, "Couldn't change the category. Try again.") };
    revalidateLedger();
    return ok("Category updated");
  });
}

export async function saveCategoryAction(input: unknown, id?: string): Promise<ActionResult<{ id: string }>> {
  return withUser(async ({ user, supabase }) => {
    const parsed = categoryFormSchema.safeParse(input);
    if (!parsed.success) return { ok: false, error: "Check the highlighted fields", fieldErrors: fieldErrors(parsed.error) };
    const v = parsed.data;
    if (id !== undefined && !uuidString.safeParse(id).success) return { ok: false, error: "That category doesn't exist." };
    if (v.parentId) {
      const { data: parent } = await supabase
        .from("categories")
        .select("category_type, parent_category_id")
        .eq("id", v.parentId)
        .maybeSingle();
      if (!parent || parent.category_type !== v.type)
        return { ok: false, error: "Choose a parent of the same kind.", fieldErrors: { parentId: "Choose another parent" } };
      if (parent.parent_category_id)
        return {
          ok: false,
          error: "Categories go two levels deep: choose a top-level parent.",
          fieldErrors: { parentId: "Choose a top-level category" },
        };
      if (id && v.parentId === id) return { ok: false, error: "A category can't be its own parent." };
    }
    const row = { name: v.name, category_type: v.type, parent_category_id: v.parentId, colour: v.colour };
    const result = id
      ? await supabase.from("categories").update(row).eq("id", id).select("id").maybeSingle()
      : await supabase
          .from("categories")
          .insert({ ...row, user_id: user.id })
          .select("id")
          .single();
    if (result.error) {
      if (result.error.code === "23505")
        return { ok: false, error: "You already have a category with that name here.", fieldErrors: { name: "Choose another name" } };
      return { ok: false, error: dbMessage(result.error, "The category couldn't be saved. Try again.") };
    }
    if (!result.data) return { ok: false, error: "That category doesn't exist." };
    revalidateLedger();
    return ok(id ? "Category updated" : "Category added", { id: result.data.id as string });
  });
}

/** Archiving hides a category from pickers; its history stays intact. */
export async function setCategoryArchivedAction(id: unknown, archived: unknown): Promise<ActionResult> {
  return withUser(async ({ supabase }) => {
    const parsed = uuidString.safeParse(id);
    if (!parsed.success || typeof archived !== "boolean") return { ok: false, error: "That category doesn't exist." };
    const { data, error } = await supabase
      .from("categories")
      .update({ is_archived: archived })
      .or(`id.eq.${parsed.data},parent_category_id.eq.${parsed.data}`)
      .select("id");
    if (error) return { ok: false, error: dbMessage(error, "Couldn't update the category. Try again.") };
    if (!data?.length) return { ok: false, error: "That category doesn't exist." };
    revalidateLedger();
    return ok(archived ? "Category archived" : "Category restored");
  });
}
