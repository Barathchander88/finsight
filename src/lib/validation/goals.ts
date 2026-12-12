/** Schemas for goal contributions and withdrawals. */
import { z } from "zod";
import { isoDateString, moneyField, optionalRecordId } from "./common";

export const CONTRIBUTION_KINDS = ["add", "withdraw"] as const;

export const contributionFormSchema = z
  .object({
    goalId: z.string().min(1),
    kind: z.enum(CONTRIBUTION_KINDS),
    amount: moneyField({ allowZero: false }),
    date: isoDateString,
    accountId: optionalRecordId,
    notes: z.string().trim().max(500, "Keep it under 500 characters").optional(),
  })
  .transform((v) => ({
    goalId: v.goalId,
    /** Signed: withdrawals are negative. */
    amountMinor: v.kind === "withdraw" ? -v.amount : v.amount,
    date: v.date,
    accountId: v.accountId,
    notes: v.notes || null,
  }));

export type ContributionFormInput = z.input<typeof contributionFormSchema>;
