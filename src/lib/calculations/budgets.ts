/**
 * Budgets (PRD §10, §18).
 *
 * Utilisation = eligible spending in the budget period ÷ budget amount × 100.
 * Eligible spending = posted expenses − posted refunds in the budget's category
 * and its sub-categories (all categories when the budget has none).
 *
 * Rollover (opt-in): the unspent part of the immediately previous period is
 * added to this period's amount. Overspending is never carried forward as a
 * reduction, and only one period is carried, so a forgotten budget cannot
 * snowball. Budgets with rollover off use their amount as entered.
 *
 * Alert levels are 50, 75, 90 and 100 percent, plus the user's own threshold.
 */
import { type DateRange, type IsoDate, addDays, addMonths, dateParts, daysBetween, fromMonthIndex, monthIndex } from "@/lib/finance/dates";
import { type Ratio, ratio } from "@/lib/finance/ratio";
import { type CategoryNode, descendantsOf, spentIn } from "./categories";
import type { LedgerEntryInput } from "./types";

export type BudgetPeriodType = "weekly" | "monthly" | "quarterly" | "yearly" | "custom";

export interface BudgetInput {
  id: string;
  name: string;
  categoryId: string | null;
  amountMinor: number;
  period: BudgetPeriodType;
  startDate: IsoDate;
  endDate: IsoDate | null;
  rollover: boolean;
  alertThresholdPercent: number;
}

export const ALERT_LEVELS = [50, 75, 90, 100] as const;

/**
 * The budget window containing `date`, counted from the budget's start date.
 * Returns null before the start, after a custom budget's end, or past end_date.
 */
export function budgetWindow(budget: Pick<BudgetInput, "period" | "startDate" | "endDate">, date: IsoDate): DateRange | null {
  if (date < budget.startDate) return null;
  if (budget.endDate && date > budget.endDate) return null;

  switch (budget.period) {
    case "custom":
      return budget.endDate ? { start: budget.startDate, end: budget.endDate } : null;
    case "weekly": {
      const weeks = Math.floor(daysBetween(budget.startDate, date) / 7);
      const start = addDays(budget.startDate, weeks * 7);
      return { start, end: addDays(start, 6) };
    }
    case "monthly":
    case "quarterly":
    case "yearly": {
      const step = budget.period === "monthly" ? 1 : budget.period === "quarterly" ? 3 : 12;
      const anchor = dateParts(budget.startDate);
      // Month-aligned when the budget starts on the 1st (the usual case).
      if (anchor.day === 1) {
        const offset = Math.floor((monthIndex(date) - monthIndex(budget.startDate)) / step) * step;
        const startIndex = monthIndex(budget.startDate) + offset;
        const start = fromMonthIndex(startIndex, 1);
        const end = addDays(fromMonthIndex(startIndex + step, 1), -1);
        return { start, end };
      }
      // Otherwise periods run from the start day, e.g. 25th to 24th.
      let start = budget.startDate;
      for (let i = 0; i < 1200; i += 1) {
        const next = addMonths(budget.startDate, (i + 1) * step);
        if (next > date) break;
        start = next;
      }
      return { start, end: addDays(addMonths(start, step), -1) };
    }
  }
}

/** The window just before `window` for the same budget, or null. */
export function previousWindow(budget: BudgetInput, window: DateRange): DateRange | null {
  if (budget.period === "custom") return null;
  return budgetWindow(budget, addDays(window.start, -1));
}

export type BudgetHealth = "on-track" | "watch" | "over" | "inactive";

export interface BudgetStatus {
  budgetId: string;
  window: DateRange | null;
  baseMinor: number;
  carriedMinor: number;
  /** base + carried. */
  availableMinor: number;
  spentMinor: number;
  /** available − spent; negative when over. */
  remainingMinor: number;
  utilisation: Ratio;
  /** For progress bars: 0–10000 bp. */
  barBp: number;
  /** Highest alert level reached (50/75/90/100), or null. */
  levelReached: number | null;
  /** True once the user's own threshold is reached. */
  thresholdReached: boolean;
  health: BudgetHealth;
  /** Days left in the window including today. */
  daysLeft: number | null;
  /** remaining ÷ days left, when positive. */
  dailyAllowanceMinor: number | null;
}

export function budgetStatus(
  budget: BudgetInput,
  entries: readonly LedgerEntryInput[],
  categories: readonly CategoryNode[],
  today: IsoDate,
): BudgetStatus {
  const window = budgetWindow(budget, today);
  const scope = budget.categoryId ? descendantsOf(budget.categoryId, categories) : null;
  if (!window) {
    return {
      budgetId: budget.id,
      window: null,
      baseMinor: budget.amountMinor,
      carriedMinor: 0,
      availableMinor: budget.amountMinor,
      spentMinor: 0,
      remainingMinor: budget.amountMinor,
      utilisation: ratio(0, budget.amountMinor),
      barBp: 0,
      levelReached: null,
      thresholdReached: false,
      health: "inactive",
      daysLeft: null,
      dailyAllowanceMinor: null,
    };
  }

  let carriedMinor = 0;
  if (budget.rollover) {
    const prev = previousWindow(budget, window);
    if (prev) {
      const prevSpent = spentIn(entries, scope, prev);
      carriedMinor = Math.max(budget.amountMinor - prevSpent, 0);
    }
  }

  const availableMinor = budget.amountMinor + carriedMinor;
  const spentMinor = spentIn(entries, scope, window);
  const remainingMinor = availableMinor - spentMinor;
  const utilisation = ratio(spentMinor, availableMinor);
  const bp = utilisation.available ? utilisation.basisPoints : 0;
  const levelReached = [...ALERT_LEVELS].reverse().find((level) => bp >= level * 100) ?? null;
  const thresholdReached = bp >= budget.alertThresholdPercent * 100;
  const daysLeft = daysBetween(today, window.end) + 1;

  return {
    budgetId: budget.id,
    window,
    baseMinor: budget.amountMinor,
    carriedMinor,
    availableMinor,
    spentMinor,
    remainingMinor,
    utilisation,
    barBp: Math.min(Math.max(bp, 0), 10_000),
    levelReached,
    thresholdReached,
    health: bp >= 10_000 ? "over" : thresholdReached ? "watch" : "on-track",
    daysLeft,
    dailyAllowanceMinor: remainingMinor > 0 && daysLeft > 0 ? Math.floor(remainingMinor / daysLeft) : null,
  };
}
