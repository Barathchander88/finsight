"use server";

/**
 * Income: edit sources, and settle expected pay (received, partly received,
 * delayed, cancelled) through the record_income_payment and set_income_status
 * database functions, which write the transaction, the income record and the
 * source's next date in one step. The next expected date is computed here from
 * the stored schedule, never taken from the browser.
 * See src/actions/_shared.ts for the rules every action follows.
 */
import { getProfile } from "@/lib/auth/dal";
import { nextIncomeDate } from "@/lib/calculations/advance";
import { incomeSourceFromRow, type IncomeSource } from "@/lib/data/rows";
import { clampedDay, dateParts, type IsoDate, todayIn } from "@/lib/finance/dates";
import { type ActionResult, fieldErrors, uuidString } from "@/lib/validation/common";
import { incomeReceiptSchema, incomeStatusSchema } from "@/lib/validation/income-ops";
import { INCOME_TYPE_LABELS, incomeFormSchema } from "@/lib/validation/setup";
import { dbMessage, ok, revalidateLedger, withUser } from "./_shared";

const NOT_FOUND = { ok: false as const, error: "That income source doesn't exist." };

async function userToday(): Promise<IsoDate> {
  const profile = await getProfile();
  return todayIn(profile?.timezone ?? "Asia/Kolkata");
}

/** The source moves on only when the payment settled is its current next date. */
function advanceTo(source: IncomeSource, expectedDate: IsoDate): IsoDate | null {
  if (source.frequency === "irregular" || !source.nextExpectedDate || expectedDate < source.nextExpectedDate) return null;
  return nextIncomeDate(source, expectedDate);
}

export async function updateIncomeSourceAction(id: unknown, input: unknown): Promise<ActionResult<{ id: string }>> {
  return withUser(async ({ supabase }) => {
    const idParsed = uuidString.safeParse(id);
    if (!idParsed.success) return NOT_FOUND;
    const parsed = incomeFormSchema.safeParse(input);
    if (!parsed.success) return { ok: false, error: "Check the highlighted fields", fieldErrors: fieldErrors(parsed.error) };
    const values = { ...parsed.data };
    // A month-end pay day (e.g. the 31st) shows as the 28th–30th in short
    // months. Keep the stored day when the new date is that day, clamped.
    const { data: current } = await supabase.from("income_sources").select("schedule_config").eq("id", idParsed.data).maybeSingle();
    const storedDay = (current?.schedule_config as { dayOfMonth?: number } | null)?.dayOfMonth;
    const next = values.next_expected_date;
    if (storedDay && next && values.payroll_frequency === "monthly" && !values.schedule_config.dayOfMonth) {
      const { year, month } = dateParts(next);
      if (clampedDay(year, month, storedDay) === next) values.schedule_config = { ...values.schedule_config, dayOfMonth: storedDay };
    }
    const { data, error } = await supabase.from("income_sources").update(values).eq("id", idParsed.data).select("id").maybeSingle();
    if (error) return { ok: false, error: dbMessage(error, "The income source couldn't be saved. Try again.") };
    if (!data) return NOT_FOUND;
    revalidateLedger();
    return ok("Income source updated", { id: data.id as string });
  });
}

export async function setIncomeSourceActiveAction(id: unknown, active: unknown): Promise<ActionResult> {
  return withUser(async ({ supabase }) => {
    const idParsed = uuidString.safeParse(id);
    if (!idParsed.success || typeof active !== "boolean") return NOT_FOUND;
    const { data, error } = await supabase
      .from("income_sources")
      .update({ is_active: active })
      .eq("id", idParsed.data)
      .select("id")
      .maybeSingle();
    if (error) return { ok: false, error: dbMessage(error, "The income source couldn't be changed. Try again.") };
    if (!data) return NOT_FOUND;
    revalidateLedger();
    return ok(active ? "Income source resumed" : "Income source paused. Past pay stays in your history.");
  });
}

export async function recordIncomeAction(input: unknown): Promise<ActionResult<{ id: string }>> {
  return withUser(async ({ supabase }) => {
    const parsed = incomeReceiptSchema.safeParse(input);
    if (!parsed.success) return { ok: false, error: "Check the highlighted fields", fieldErrors: fieldErrors(parsed.error) };
    const v = parsed.data;
    if (!uuidString.safeParse(v.sourceId).success) return NOT_FOUND;
    if (!uuidString.safeParse(v.accountId).success)
      return { ok: false, error: "Choose an account you own.", fieldErrors: { accountId: "Choose an account" } };
    if (v.receivedDate > (await userToday())) {
      return { ok: false, error: "Money received can't be dated in the future.", fieldErrors: { receivedDate: "Use today or earlier" } };
    }

    const { data: row } = await supabase.from("income_sources").select("*").eq("id", v.sourceId).maybeSingle();
    if (!row) return NOT_FOUND;
    const source = incomeSourceFromRow(row);
    const expectedDate = (source.frequency === "irregular" || !v.expectedDate ? v.receivedDate : v.expectedDate) as IsoDate;

    // Only a payment that completes the expected amount moves the schedule on.
    const { data: record } = await supabase
      .from("income_records")
      .select("received_amount_minor")
      .eq("income_source_id", source.id)
      .eq("expected_date", expectedDate)
      .maybeSingle();
    const total = ((record?.received_amount_minor as number | undefined) ?? 0) + v.amount;
    const next = total >= source.netAmountMinor ? advanceTo(source, expectedDate) : null;

    // Income category: the one this source's pay last used, else the default matching its kind.
    const { data: last } = await supabase
      .from("transactions")
      .select("category_id")
      .eq("income_source_id", source.id)
      .is("deleted_at", null)
      .not("category_id", "is", null)
      .order("transaction_date", { ascending: false })
      .limit(1)
      .maybeSingle();
    let category = (last?.category_id as string | null | undefined) ?? null;
    if (!category) {
      const { data: match } = await supabase
        .from("categories")
        .select("id")
        .eq("category_type", "income")
        .ilike("name", INCOME_TYPE_LABELS[source.incomeType])
        .limit(1)
        .maybeSingle();
      category = (match?.id as string | undefined) ?? null;
    }

    const { data, error } = await supabase.rpc("record_income_payment", {
      p_source: source.id,
      p_expected_date: expectedDate,
      p_amount_minor: v.amount,
      p_received_date: v.receivedDate,
      p_account: v.accountId,
      p_category: category,
      p_next_expected: next,
    });
    if (error) return { ok: false, error: dbMessage(error, "The payment couldn't be recorded. Try again.") };
    revalidateLedger();
    return ok(
      total >= source.netAmountMinor || source.frequency === "irregular" ? "Payment recorded as received" : "Part payment recorded",
      {
        id: data as string,
      },
    );
  });
}

export async function setIncomeStatusAction(input: unknown): Promise<ActionResult> {
  return withUser(async ({ supabase }) => {
    const parsed = incomeStatusSchema.safeParse(input);
    if (!parsed.success) return { ok: false, error: "Check the highlighted fields", fieldErrors: fieldErrors(parsed.error) };
    const v = parsed.data;
    if (!uuidString.safeParse(v.sourceId).success) return NOT_FOUND;
    const { data: row } = await supabase.from("income_sources").select("*").eq("id", v.sourceId).maybeSingle();
    if (!row) return NOT_FOUND;
    const source = incomeSourceFromRow(row);
    const next = v.status === "cancelled" ? advanceTo(source, v.expectedDate) : null;

    const { error } = await supabase.rpc("set_income_status", {
      p_source: source.id,
      p_expected_date: v.expectedDate,
      p_status: v.status,
      p_note: v.note,
      p_next_expected: next,
    });
    if (error) return { ok: false, error: dbMessage(error, "The payment couldn't be updated. Try again.") };
    revalidateLedger();
    return ok(
      v.status === "delayed"
        ? "Marked as delayed. It stays on the list until it arrives."
        : "Marked as not coming. It won't be expected again.",
    );
  });
}
