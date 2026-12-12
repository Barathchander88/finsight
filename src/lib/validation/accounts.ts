/** Schemas for editing accounts and correcting their balances. */
import { z } from "zod";
import { isoDateString, moneyField } from "./common";

export const balanceAdjustmentSchema = z.object({
  accountId: z.string().min(1),
  /** What the bank or card statement shows today. Cards: the amount owed. */
  actualBalance: moneyField({ allowNegative: true }),
  date: isoDateString,
  note: z.string().trim().max(200).optional(),
});

export type BalanceAdjustmentInput = z.input<typeof balanceAdjustmentSchema>;
