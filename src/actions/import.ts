"use server";

/**
 * Bank-statement import. The browser sends the raw CSV text and the column
 * mapping; this action parses and validates every row again (amounts are never
 * taken from the browser), checks for rows already recorded, then writes the
 * batch atomically through the import_transactions database function.
 * See src/actions/_shared.ts for the rules every action follows.
 */
import { createHash } from "node:crypto";
import { getProfile } from "@/lib/auth/dal";
import { CsvError, parseCsv } from "@/lib/csv/csv";
import { validateRows } from "@/lib/csv/import";
import { type IsoDate, todayIn } from "@/lib/finance/dates";
import type { ValidateOptions } from "@/lib/csv/import";
import { type ActionResult, fieldErrors, uuidString } from "@/lib/validation/common";
import { importRequestSchema, selectRows } from "@/lib/validation/import";
import { dbMessage, ok, revalidateLedger, withUser } from "./_shared";

export async function importTransactionsAction(input: unknown): Promise<ActionResult<{ batchId: string; imported: number }>> {
  return withUser(async ({ user, supabase }) => {
    const parsed = importRequestSchema.safeParse(input);
    if (!parsed.success)
      return { ok: false, error: parsed.error.issues[0]?.message ?? "Check the import settings", fieldErrors: fieldErrors(parsed.error) };
    const v = parsed.data;

    let csv;
    try {
      csv = parseCsv(v.csv);
    } catch (e) {
      return { ok: false, error: e instanceof CsvError ? e.message : "The file couldn't be read as CSV." };
    }

    const { data: account } = await supabase
      .from("financial_accounts")
      .select("id, account_nature, is_active")
      .eq("id", v.accountId)
      .maybeSingle();
    if (!account) return { ok: false, error: "Choose an account you own.", fieldErrors: { accountId: "Choose an account" } };
    if (!account.is_active) return { ok: false, error: "That account is archived. Restore it first or choose another." };

    const profile = await getProfile();
    const today = todayIn(profile?.timezone ?? "Asia/Kolkata");

    const { data: categories, error: catError } = await supabase.from("categories").select("id, name, category_type, is_archived");
    if (catError) return { ok: false, error: "Your categories couldn't be read. Try again." };

    // First pass without history, to learn the file's date range.
    const firstPass = validateRows(csv.rows, {
      mapping: v.mapping,
      accountId: v.accountId,
      existing: [],
      accountNature: account.account_nature,
      categories: (categories ?? []).map((c) => ({
        id: c.id as string,
        name: c.name as string,
        type: c.category_type as "expense" | "income",
        isArchived: c.is_archived as boolean,
      })),
      today,
    });
    const dates = firstPass.flatMap((r) => (r.date ? [r.date] : [])).sort();
    const existing: Array<ValidateOptions["existing"][number]> = [];
    if (dates.length) {
      for (let from = 0; from < 200_000; from += 1000) {
        const { data, error } = await supabase
          .from("transactions")
          .select("id, transaction_date, amount_minor, account_delta_minor, title, external_reference")
          .eq("account_id", v.accountId)
          .is("deleted_at", null)
          .gte("transaction_date", dates[0]!)
          .lte("transaction_date", dates[dates.length - 1]!)
          .order("id")
          .range(from, from + 999);
        if (error) return { ok: false, error: "Your existing transactions couldn't be checked for duplicates. Try again." };
        for (const r of data) {
          existing.push({
            accountId: v.accountId,
            date: r.transaction_date as IsoDate,
            amountMinor: r.amount_minor as number,
            accountDeltaMinor: r.account_delta_minor as number,
            title: r.title as string,
            externalReference: (r.external_reference as string | null) ?? null,
            deleted: false,
          });
        }
        if (data.length < 1000) break;
      }
    }

    const rows = validateRows(csv.rows, {
      mapping: v.mapping,
      accountId: v.accountId,
      existing,
      accountNature: account.account_nature,
      categories: (categories ?? []).map((c) => ({
        id: c.id as string,
        name: c.name as string,
        type: c.category_type as "expense" | "income",
        isArchived: c.is_archived as boolean,
      })),
      today,
    });
    const chosen = selectRows(rows, v.excludedLines, v.includedDuplicateLines);
    if (chosen.length === 0) return { ok: false, error: "No valid rows are selected. Fix the mapping or tick some rows." };

    const payload = chosen.map((r) => ({
      title: r.title,
      transaction_type: r.type,
      amount_minor: r.amountMinor,
      transaction_date: r.date,
      category_id: r.categoryId,
      external_reference: r.reference ?? "",
      notes: null,
    }));
    const sha = createHash("sha256").update(v.csv, "utf8").digest("hex");
    const rejected = rows.filter((r) => r.errors.length > 0).length;
    const duplicates = rows.filter((r) => r.duplicate !== null && !chosen.includes(r)).length;

    const { data: batchId, error } = await supabase.rpc("import_transactions", {
      p_account: v.accountId,
      p_filename: v.filename,
      p_file_sha256: sha,
      p_rows: payload,
      p_total_rows: rows.length,
      p_rejected_rows: rejected,
      p_duplicate_rows: duplicates,
    });
    if (error) return { ok: false, error: dbMessage(error, "The import couldn't be saved. Nothing was added. Try again.") };

    // The inbox note is best-effort: the import itself has already succeeded.
    await supabase.from("notifications").insert({
      user_id: user.id,
      kind: "import_completed",
      title: `Imported ${chosen.length} ${chosen.length === 1 ? "transaction" : "transactions"}`,
      body: `${v.filename}: ${chosen.length} added${rejected ? `, ${rejected} skipped with errors` : ""}${duplicates ? `, ${duplicates} possible duplicates left out` : ""}.`.slice(
        0,
        1000,
      ),
      link: `/transactions?batch=${batchId as string}`,
      dedupe_key: `import:${batchId as string}`,
    });

    revalidateLedger();
    return ok(`Imported ${chosen.length} ${chosen.length === 1 ? "transaction" : "transactions"}`, {
      batchId: batchId as string,
      imported: chosen.length,
    });
  });
}

/** Removes every transaction of a completed import in one step. */
export async function undoImportAction(batchId: unknown): Promise<ActionResult<{ removed: number }>> {
  return withUser(async ({ supabase }) => {
    const parsed = uuidString.safeParse(batchId);
    if (!parsed.success) return { ok: false, error: "That import doesn't exist." };
    const { data, error } = await supabase.rpc("undo_import", { p_batch: parsed.data });
    if (error)
      return {
        ok: false,
        error:
          error.code === "P0002"
            ? "That import was already undone or doesn't exist."
            : dbMessage(error, "The import couldn't be undone. Try again."),
      };
    revalidateLedger();
    const removed = (data as number | null) ?? 0;
    return ok(`Import undone: ${removed} ${removed === 1 ? "transaction" : "transactions"} removed`, { removed });
  });
}
