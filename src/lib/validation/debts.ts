/** Schemas for debts and debt payments. Rates are stored as basis points. */
import { z } from "zod";
import { LIABILITY_TYPES, type LiabilityType } from "@/lib/data/rows";
import { isoDateString, moneyField, optionalIsoDate, optionalMoneyField, optionalRecordId } from "./common";

export const LIABILITY_TYPE_LABELS: Record<LiabilityType, string> = {
  personal_loan: "Personal loan",
  education_loan: "Education loan",
  home_loan: "Home loan",
  vehicle_loan: "Vehicle loan",
  credit_card: "Credit card",
  informal_loan: "Loan from family or friends",
  other: "Other debt",
};

/** "10.5" or "10.5%" → 1050 basis points, parsed as text (no floats). Max 1000%. */
export function parsePercentToBp(input: string): number | null {
  const clean = input.trim().replace(/%$/, "").trim();
  const m = /^(\d{1,4})(?:\.(\d{1,2}))?$/.exec(clean);
  if (!m) return null;
  const bp = Number(m[1]) * 100 + Number((m[2] ?? "").padEnd(2, "0"));
  return bp <= 100_000 ? bp : null;
}

/** 1050 → "10.5" (for editing). */
export function bpToPercentText(bp: number): string {
  const whole = Math.trunc(bp / 100);
  const frac = bp % 100;
  return frac === 0 ? `${whole}` : `${whole}.${String(frac).padStart(2, "0").replace(/0$/, "")}`;
}

const optionalRate = z
  .string()
  .optional()
  .transform((v, ctx) => {
    if (!v || v.trim() === "") return null;
    const bp = parsePercentToBp(v);
    if (bp === null) {
      ctx.addIssue({ code: "custom", message: "Enter a yearly rate like 10.5" });
      return z.NEVER;
    }
    return bp;
  });

export const liabilityFormSchema = z
  .object({
    name: z.string().trim().min(1, "Name the debt").max(80, "Keep it under 80 characters"),
    type: z.enum(LIABILITY_TYPES),
    lender: z.string().trim().max(120).optional(),
    principal: optionalMoneyField(),
    outstanding: moneyField(),
    rate: optionalRate,
    emi: optionalMoneyField(),
    minimumDue: optionalMoneyField(),
    nextDueDate: optionalIsoDate,
    startDate: optionalIsoDate,
    closureDate: optionalIsoDate,
    linkedAccountId: optionalRecordId,
  })
  .superRefine((v, ctx) => {
    if (v.principal !== null && v.outstanding > v.principal) {
      ctx.addIssue({ code: "custom", path: ["outstanding"], message: "Outstanding can't be more than the amount borrowed" });
    }
    if (v.startDate && v.closureDate && v.closureDate < v.startDate) {
      ctx.addIssue({ code: "custom", path: ["closureDate"], message: "The closure date can't be before the start date" });
    }
    if (v.linkedAccountId && v.type !== "credit_card") {
      ctx.addIssue({ code: "custom", path: ["linkedAccountId"], message: "Only a credit-card debt can be linked to a card account" });
    }
  })
  .transform((v) => ({
    name: v.name,
    liability_type: v.type,
    lender: v.lender || null,
    original_principal_minor: v.principal,
    outstanding_balance_minor: v.outstanding,
    interest_rate_bp: v.rate,
    monthly_payment_minor: v.emi,
    minimum_due_minor: v.minimumDue,
    next_due_date: v.nextDueDate,
    start_date: v.startDate,
    expected_closure_date: v.closureDate,
    linked_account_id: v.linkedAccountId,
  }));

export type LiabilityFormInput = z.input<typeof liabilityFormSchema>;

export const debtPaymentSchema = z
  .object({
    liabilityId: z.string().min(1),
    date: isoDateString,
    principal: moneyField(),
    interest: optionalMoneyField(),
    fees: optionalMoneyField(),
    accountId: z.string().min(1, "Choose the account you paid from"),
    chargesCategoryId: optionalRecordId,
    notes: z.string().trim().max(500, "Keep it under 500 characters").optional(),
  })
  .superRefine((v, ctx) => {
    if (v.principal + (v.interest ?? 0) + (v.fees ?? 0) <= 0) {
      ctx.addIssue({ code: "custom", path: ["principal"], message: "Enter the amount paid" });
    }
  })
  .transform((v) => ({
    liabilityId: v.liabilityId,
    date: v.date,
    principalMinor: v.principal,
    interestMinor: v.interest ?? 0,
    feesMinor: v.fees ?? 0,
    accountId: v.accountId,
    chargesCategoryId: v.chargesCategoryId,
    notes: v.notes || null,
  }));

export type DebtPaymentInput = z.input<typeof debtPaymentSchema>;
