/**
 * Schemas for ledger entries. The same schema validates the form in the
 * browser and the payload on the server. The signed account delta is worked
 * out on the server from the account's nature, never trusted from the client.
 */
import { z } from "zod";
import { PAYMENT_METHODS } from "@/lib/data/rows";
import { isoDateString, moneyField, optionalRecordId, recordId, uuidString } from "./common";

export const ENTRY_TYPES = ["expense", "income", "refund", "adjustment"] as const;
export type EntryType = (typeof ENTRY_TYPES)[number];

export const ENTRY_TYPE_LABELS: Record<EntryType | "transfer", string> = {
  expense: "Expense",
  income: "Income",
  refund: "Refund",
  adjustment: "Balance adjustment",
  transfer: "Transfer",
};

export const PAYMENT_METHOD_LABELS: Record<(typeof PAYMENT_METHODS)[number], string> = {
  upi: "UPI",
  card: "Card",
  net_banking: "Net banking",
  cash: "Cash",
  cheque: "Cheque",
  wallet: "Wallet",
  auto_debit: "Auto-debit",
  other: "Other",
};

const tagsField = z
  .string()
  .optional()
  .transform((v, ctx) => {
    const tags = [
      ...new Set(
        (v ?? "")
          .split(",")
          .map((t) => t.trim().toLowerCase())
          .filter(Boolean),
      ),
    ];
    if (tags.length > 20) ctx.addIssue({ code: "custom", message: "Use up to 20 tags" });
    if (tags.some((t) => t.length > 40)) ctx.addIssue({ code: "custom", message: "Keep each tag under 40 characters" });
    return tags;
  });

const optionalText = (max: number, message: string) =>
  z
    .string()
    .trim()
    .max(max, message)
    .optional()
    .transform((v) => (v ? v : null));

export const transactionFormSchema = z
  .object({
    type: z.enum(ENTRY_TYPES),
    title: z.string().trim().min(1, "Describe it, e.g. Groceries at BigBasket").max(140, "Keep it under 140 characters"),
    amount: moneyField({ allowZero: false }),
    date: isoDateString,
    accountId: recordId,
    categoryId: optionalRecordId,
    paymentMethod: z.union([z.enum(PAYMENT_METHODS), z.literal(""), z.literal("none")]).optional(),
    status: z.enum(["posted", "pending"]),
    notes: optionalText(2000, "Keep notes under 2,000 characters"),
    tags: tagsField,
    reference: optionalText(200, "Keep the reference under 200 characters"),
    /** Adjustments only: does the balance go up or down? */
    direction: z.enum(["increase", "decrease"]).optional(),
  })
  .superRefine((v, ctx) => {
    if (v.type === "adjustment" && !v.direction)
      ctx.addIssue({ code: "custom", path: ["direction"], message: "Choose whether the balance goes up or down" });
  })
  .transform((v) => ({
    type: v.type,
    title: v.title,
    amountMinor: v.amount,
    date: v.date,
    accountId: v.accountId,
    categoryId: v.type === "adjustment" ? null : v.categoryId,
    paymentMethod: v.paymentMethod && v.paymentMethod !== "none" ? v.paymentMethod : null,
    status: v.status,
    notes: v.notes,
    tags: v.tags,
    reference: v.reference,
    /** +1 money arrives in the account, −1 it leaves. */
    direction: (v.type === "income" || v.type === "refund" ? 1 : v.type === "expense" ? -1 : v.direction === "increase" ? 1 : -1) as 1 | -1,
  }));

export type TransactionFormInput = z.input<typeof transactionFormSchema>;
export type TransactionFormOutput = z.output<typeof transactionFormSchema>;

export const transferFormSchema = z
  .object({
    fromAccountId: recordId,
    toAccountId: recordId,
    amount: moneyField({ allowZero: false }),
    date: isoDateString,
    title: z.string().trim().max(140).optional(),
    status: z.enum(["posted", "pending"]),
    notes: optionalText(2000, "Keep notes under 2,000 characters"),
  })
  .superRefine((v, ctx) => {
    if (v.fromAccountId === v.toAccountId)
      ctx.addIssue({ code: "custom", path: ["toAccountId"], message: "Choose a different account to move money into" });
  })
  .transform((v) => ({
    fromAccountId: v.fromAccountId,
    toAccountId: v.toAccountId,
    amountMinor: v.amount,
    date: v.date,
    title: v.title || "Transfer",
    status: v.status,
    notes: v.notes,
  }));

export type TransferFormInput = z.input<typeof transferFormSchema>;

/** Up to 500 ids for bulk actions. */
export const idListSchema = z.array(uuidString).min(1, "Select at least one transaction").max(500, "Select up to 500 at a time");

export const categoryFormSchema = z.object({
  name: z.string().trim().min(1, "Name the category").max(60, "Keep it under 60 characters"),
  type: z.enum(["expense", "income"]),
  parentId: optionalRecordId,
  colour: z
    .string()
    .regex(/^#[0-9a-fA-F]{6}$/, "Choose a colour")
    .optional()
    .transform((v) => v ?? null),
});

export type CategoryFormInput = z.input<typeof categoryFormSchema>;
