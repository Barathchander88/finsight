/**
 * Schemas for settling expected pay: recording money received (in full or in
 * part) and marking a payment delayed or cancelled. Ids are checked as
 * non-empty strings here (so the preview's sample ids validate) and as UUIDs
 * again in the server action before any database call.
 */
import { z } from "zod";
import { isoDateString, moneyField } from "./common";

export const recordId = z.string().trim().min(1, "Choose an item").max(64);

export const incomeReceiptSchema = z.object({
  sourceId: recordId,
  /** The scheduled date this payment settles. Empty for irregular income (the received date is used). */
  expectedDate: z.union([isoDateString, z.literal("")]).optional(),
  amount: moneyField({ allowZero: false }),
  receivedDate: isoDateString,
  accountId: recordId.refine((v) => v !== "none", "Choose the account it arrived in"),
});

export type IncomeReceiptInput = z.input<typeof incomeReceiptSchema>;

export const INCOME_STATUS_CHOICES = ["delayed", "cancelled"] as const;

export const incomeStatusSchema = z.object({
  sourceId: recordId,
  expectedDate: isoDateString,
  status: z.enum(INCOME_STATUS_CHOICES),
  note: z
    .string()
    .trim()
    .max(200, "Keep the note under 200 characters")
    .optional()
    .transform((v) => v || null),
});

export type IncomeStatusInput = z.input<typeof incomeStatusSchema>;
