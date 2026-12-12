/** Schema for creating and editing budgets (PRD §10). */
import { z } from "zod";
import { isoDateString, moneyField, optionalIsoDate } from "./common";

export const BUDGET_PERIODS = ["weekly", "monthly", "quarterly", "yearly", "custom"] as const;

export const BUDGET_PERIOD_LABELS: Record<(typeof BUDGET_PERIODS)[number], string> = {
  weekly: "Every week",
  monthly: "Every month",
  quarterly: "Every quarter",
  yearly: "Every year",
  custom: "One-off dates",
};

export const budgetFormSchema = z
  .object({
    name: z.string().trim().min(1, "Name the budget, e.g. Food").max(80, "Keep it under 80 characters"),
    /** "none" = all spending. */
    categoryId: z.string().trim().max(64).optional(),
    amount: moneyField({ allowZero: false }),
    period: z.enum(BUDGET_PERIODS),
    startDate: isoDateString,
    endDate: optionalIsoDate,
    rollover: z.boolean(),
    alertThreshold: z.coerce.number().int("Use a whole number").min(1, "Use 1 to 100").max(100, "Use 1 to 100"),
  })
  .superRefine((v, ctx) => {
    if (v.period === "custom" && !v.endDate)
      ctx.addIssue({ code: "custom", path: ["endDate"], message: "A one-off budget needs an end date" });
    if (v.endDate && v.endDate < v.startDate)
      ctx.addIssue({ code: "custom", path: ["endDate"], message: "End on or after the start date" });
    if (v.period === "custom" && v.rollover)
      ctx.addIssue({ code: "custom", path: ["rollover"], message: "A one-off budget has no earlier period to carry from" });
  })
  .transform((v) => ({
    name: v.name,
    category_id: !v.categoryId || v.categoryId === "none" ? null : v.categoryId,
    amount_minor: v.amount,
    period_type: v.period,
    start_date: v.startDate,
    end_date: v.endDate,
    rollover_enabled: v.rollover,
    alert_threshold: v.alertThreshold,
  }));

export type BudgetFormInput = z.input<typeof budgetFormSchema>;
