/**
 * Schemas for the records captured during onboarding and Quick add. The same
 * schema validates the form in the browser and the payload on the server.
 */
import { z } from "zod";
import { ACCOUNT_TYPES, COMMITMENT_KINDS, GOAL_CATEGORIES, INCOME_TYPES } from "@/lib/data/rows";
import { INTERVAL_UNITS, PAYROLL_FREQUENCIES, RECURRENCE_FREQUENCIES, type ScheduleConfig } from "@/lib/finance/schedules";
import { currencyCode, isoDateString, moneyField, optionalIsoDate, optionalMoneyField, optionalRecordId } from "./common";

// ---------------------------------------------------------------------------
// Accounts
// ---------------------------------------------------------------------------
export const ACCOUNT_TYPE_LABELS: Record<(typeof ACCOUNT_TYPES)[number], string> = {
  savings: "Savings account",
  current: "Current account",
  cash: "Cash wallet",
  digital_wallet: "Digital wallet",
  credit_card: "Credit card",
  other: "Other account",
};

export const accountFormSchema = z
  .object({
    name: z.string().trim().min(1, "Give the account a name").max(80, "Keep it under 80 characters"),
    type: z.enum(ACCOUNT_TYPES),
    institution: z.string().trim().max(120).optional(),
    currency: currencyCode,
    openingBalance: z.string(),
    openingBalanceDate: isoDateString,
  })
  .transform((v, ctx) => {
    const isCard = v.type === "credit_card";
    const parsed = moneyField({ allowNegative: !isCard }).safeParse(v.openingBalance);
    if (!parsed.success) {
      ctx.addIssue({ code: "custom", path: ["openingBalance"], message: parsed.error.issues[0]?.message ?? "Enter an amount" });
      return z.NEVER;
    }
    return {
      account_name: v.name,
      account_type: v.type,
      account_nature: isCard ? ("liability" as const) : ("asset" as const),
      institution_name: v.institution || null,
      currency: v.currency,
      opening_balance_minor: parsed.data,
      opening_balance_date: v.openingBalanceDate,
    };
  });

export type AccountFormInput = z.input<typeof accountFormSchema>;

// ---------------------------------------------------------------------------
// Income sources
// ---------------------------------------------------------------------------
export const INCOME_TYPE_LABELS: Record<(typeof INCOME_TYPES)[number], string> = {
  salary: "Salary",
  freelance: "Freelance",
  business: "Business",
  rental: "Rental income",
  interest: "Interest",
  dividends: "Dividends",
  gifts: "Gifts",
  reimbursements: "Reimbursements",
  other: "Other income",
};

const dayOfMonth = z.coerce.number().int().min(1, "Use a day from 1 to 31").max(31, "Use a day from 1 to 31");

export const incomeFormSchema = z
  .object({
    name: z.string().trim().min(1, "Who pays you? e.g. your employer or client").max(80),
    incomeType: z.enum(INCOME_TYPES),
    netAmount: moneyField({ allowZero: false }),
    grossAmount: optionalMoneyField(),
    deductions: optionalMoneyField(),
    frequency: z.enum(PAYROLL_FREQUENCIES),
    nextExpectedDate: optionalIsoDate,
    payDay1: z.string().optional(),
    payDay2: z.string().optional(),
    intervalUnit: z.enum(INTERVAL_UNITS).optional(),
    intervalCount: z.string().optional(),
    defaultAccountId: optionalRecordId,
  })
  .transform((v, ctx) => {
    const config: ScheduleConfig = {};
    let next = v.nextExpectedDate;

    if (v.frequency === "twice_monthly") {
      const a = dayOfMonth.safeParse(v.payDay1);
      const b = dayOfMonth.safeParse(v.payDay2);
      if (!a.success) ctx.addIssue({ code: "custom", path: ["payDay1"], message: "Use a day from 1 to 31" });
      if (!b.success) ctx.addIssue({ code: "custom", path: ["payDay2"], message: "Use a day from 1 to 31" });
      if (a.success && b.success) {
        if (a.data === b.data) ctx.addIssue({ code: "custom", path: ["payDay2"], message: "Choose two different days" });
        config.payDays = [Math.min(a.data, b.data), Math.max(a.data, b.data)];
      }
      next = null;
    } else if (v.frequency === "irregular") {
      next = null;
    } else if (!next) {
      ctx.addIssue({ code: "custom", path: ["nextExpectedDate"], message: "When do you expect the next payment?" });
    }

    if (v.frequency === "custom") {
      const count = z.coerce.number().int().min(1).max(366).safeParse(v.intervalCount);
      if (!count.success || !v.intervalUnit) {
        ctx.addIssue({ code: "custom", path: ["intervalCount"], message: "Say how often, e.g. every 3 weeks" });
      } else {
        config.interval = { unit: v.intervalUnit, count: count.data };
      }
    }

    if (v.grossAmount !== null && v.deductions !== null && v.grossAmount - v.deductions !== v.netAmount) {
      ctx.addIssue({
        code: "custom",
        path: ["deductions"],
        message: "Gross minus deductions should equal the take-home amount",
      });
    }

    return {
      source_name: v.name,
      income_type: v.incomeType,
      amount_basis: "take_home" as const,
      net_amount_minor: v.netAmount,
      gross_amount_minor: v.grossAmount,
      deduction_amount_minor: v.deductions,
      payroll_frequency: v.frequency,
      next_expected_date: next,
      schedule_config: config,
      default_account_id: v.defaultAccountId,
    };
  });

export type IncomeFormInput = z.input<typeof incomeFormSchema>;

// ---------------------------------------------------------------------------
// Recurring commitments
// ---------------------------------------------------------------------------
export const COMMITMENT_KIND_LABELS: Record<(typeof COMMITMENT_KINDS)[number], string> = {
  rent: "Rent",
  family_support: "Family support",
  bills: "Bills",
  loan_payment: "Loan payment",
  subscription: "Subscription",
  insurance: "Insurance",
  salary: "Salary",
  other: "Custom",
};

export const commitmentFormSchema = z
  .object({
    title: z.string().trim().min(1, "Name it, e.g. Netflix or Flat rent").max(80),
    kind: z.enum(COMMITMENT_KINDS),
    amount: moneyField({ allowZero: false }),
    frequency: z.enum(RECURRENCE_FREQUENCIES),
    nextDueDate: isoDateString,
    endDate: optionalIsoDate,
    intervalUnit: z.enum(INTERVAL_UNITS).optional(),
    intervalCount: z.string().optional(),
  })
  .transform((v, ctx) => {
    const config: ScheduleConfig = {};
    if (v.frequency === "custom") {
      const count = z.coerce.number().int().min(1).max(366).safeParse(v.intervalCount);
      if (!count.success || !v.intervalUnit) {
        ctx.addIssue({ code: "custom", path: ["intervalCount"], message: "Say how often, e.g. every 2 months" });
      } else {
        config.interval = { unit: v.intervalUnit, count: count.data };
      }
    }
    if (v.endDate && v.endDate < v.nextDueDate) {
      ctx.addIssue({ code: "custom", path: ["endDate"], message: "The end date can't be before the next due date" });
    }
    return {
      title: v.title,
      commitment_kind: v.kind,
      amount_minor: v.amount,
      transaction_type: "expense" as const,
      frequency: v.frequency,
      interval_config: config,
      next_due_date: v.nextDueDate,
      end_date: v.endDate,
    };
  });

export type CommitmentFormInput = z.input<typeof commitmentFormSchema>;

// ---------------------------------------------------------------------------
// Savings goals
// ---------------------------------------------------------------------------
export const GOAL_CATEGORY_LABELS: Record<(typeof GOAL_CATEGORIES)[number], string> = {
  emergency_fund: "Emergency fund",
  travel: "Travel",
  electronics: "Electronics",
  education: "Education",
  vehicle: "Vehicle",
  house: "House",
  wedding: "Wedding",
  debt_repayment: "Debt repayment",
  custom: "Something else",
};

export const goalFormSchema = z
  .object({
    name: z.string().trim().min(1, "Name your goal").max(80),
    category: z.enum(GOAL_CATEGORIES),
    target: moneyField({ allowZero: false }),
    saved: optionalMoneyField(),
    targetDate: optionalIsoDate,
    priority: z.enum(["high", "medium", "low"]),
  })
  .transform((v) => ({
    name: v.name,
    category: v.category,
    target_amount_minor: v.target,
    current_amount_minor: v.saved ?? 0,
    target_date: v.targetDate,
    priority: v.priority,
    status: (v.saved ?? 0) >= v.target ? ("achieved" as const) : ("active" as const),
  }));

export type GoalFormInput = z.input<typeof goalFormSchema>;
