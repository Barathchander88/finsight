/**
 * Schemas for paying, skipping, pausing and editing recurring commitments.
 * Ids are checked as non-empty strings (so the preview's sample ids validate)
 * and as UUIDs again in the server action.
 */
import { z } from "zod";
import { isoDateString, moneyField } from "./common";
import { recordId } from "./income-ops";
import { type CommitmentFormInput, commitmentFormSchema } from "./setup";

export const recurringPaymentSchema = z.object({
  ruleId: recordId,
  scheduledDate: isoDateString,
  amount: moneyField({ allowZero: false }),
  paidDate: isoDateString,
  accountId: recordId.refine((v) => v !== "none", "Choose the account it was paid from"),
});

export type RecurringPaymentInput = z.input<typeof recurringPaymentSchema>;

export const recurringSkipSchema = z.object({ ruleId: recordId, scheduledDate: isoDateString });

export const RULE_STATUSES = ["active", "paused", "cancelled"] as const;
export const ruleStatusSchema = z.enum(RULE_STATUSES);

const optionalRef = z
  .string()
  .optional()
  .transform((v) => (!v || v === "none" ? null : v));

/** Editing a commitment: the Quick add fields plus category, account and reminder. */
export const commitmentEditSchema = z
  .object({
    title: z.string(),
    kind: z.string(),
    amount: z.string(),
    frequency: z.string(),
    nextDueDate: z.string(),
    endDate: z.string().optional(),
    intervalUnit: z.string().optional(),
    intervalCount: z.string().optional(),
    categoryId: z.string().optional(),
    accountId: z.string().optional(),
    reminderDays: z.string().optional(),
  })
  .transform((v, ctx) => {
    const base = commitmentFormSchema.safeParse(v);
    if (!base.success) {
      for (const issue of base.error.issues) ctx.addIssue({ code: "custom", path: issue.path, message: issue.message });
    }
    const reminder = z.coerce
      .number()
      .int()
      .min(0)
      .max(30)
      .safeParse(v.reminderDays ?? "3");
    if (!reminder.success) ctx.addIssue({ code: "custom", path: ["reminderDays"], message: "Use 0 to 30 days" });
    if (!base.success || !reminder.success) return z.NEVER;
    const rest: Omit<typeof base.data, "transaction_type"> & { transaction_type?: unknown } = { ...base.data };
    delete rest.transaction_type;
    return {
      ...rest,
      category_id: optionalRef.parse(v.categoryId),
      account_id: optionalRef.parse(v.accountId),
      reminder_days_before: reminder.data,
    };
  });

export type CommitmentEditInput = CommitmentFormInput & { categoryId?: string; accountId?: string; reminderDays?: string };
