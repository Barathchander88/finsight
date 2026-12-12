/**
 * Budgets: each budget's current period, utilisation and pace, plus the
 * spending this month that no budget covers. Figures come from
 * calculations/budgets.ts (PRD §10, §18).
 */
import { type BudgetStatus, budgetStatus } from "@/lib/calculations/budgets";
import { type CategorySpend, descendantsOf, spendingByCategory } from "@/lib/calculations/categories";
import type { Budget } from "@/lib/data/rows";
import { type DateRange, type IsoDate, endOfMonth, startOfMonth } from "@/lib/finance/dates";
import { sumMinor } from "@/lib/finance/money";
import { type Ratio, ratio } from "@/lib/finance/ratio";
import type { Workspace } from "@/lib/workspace/types";

export interface BudgetRow {
  budget: Budget;
  status: BudgetStatus;
  categoryName: string;
  colour: string | null;
  /** Query string for the Transactions page showing this budget's spending. */
  transactionsQuery: string;
}

export interface BudgetsView {
  today: IsoDate;
  month: DateRange;
  rows: BudgetRow[];
  /** Category budgets only: the all-spending budget overlaps them. */
  categoryBudgetedMinor: number;
  categorySpentMinor: number;
  categoryUtilisation: Ratio;
  overall: BudgetRow | null;
  overCount: number;
  watchCount: number;
  /**
   * Spending this month per top-level category that no category budget covers
   * (amounts in budgeted sub-categories are taken out). Shares are of all spending.
   */
  unbudgeted: CategorySpend[];
}

export function budgetTransactionsQuery(budget: Pick<Budget, "categoryId">, window: DateRange | null): string {
  const params = new URLSearchParams();
  if (budget.categoryId) params.set("category", budget.categoryId);
  params.set("type", "expense");
  if (window) {
    params.set("from", window.start);
    params.set("to", window.end);
  }
  return params.toString();
}

export function budgetsView(w: Workspace): BudgetsView {
  const today = w.settings.today;
  const month = { start: startOfMonth(today), end: endOfMonth(today) };
  const byId = new Map(w.categories.map((c) => [c.id, c]));

  const rows = w.budgets
    .map((budget): BudgetRow => {
      const status = budgetStatus(budget, w.transactions, w.categories, today);
      const category = budget.categoryId ? byId.get(budget.categoryId) : undefined;
      return {
        budget,
        status,
        categoryName: budget.categoryId ? (category?.name ?? "Deleted category") : "All spending",
        colour: category?.colour ?? null,
        transactionsQuery: budgetTransactionsQuery(budget, status.window),
      };
    })
    .sort((a, b) => {
      if ((a.budget.categoryId === null) !== (b.budget.categoryId === null)) return a.budget.categoryId === null ? 1 : -1;
      const ua = a.status.utilisation.available ? a.status.utilisation.basisPoints : -1;
      const ub = b.status.utilisation.available ? b.status.utilisation.basisPoints : -1;
      return ub - ua || a.budget.name.localeCompare(b.budget.name);
    });

  const live = rows.filter((r) => r.status.health !== "inactive");
  const category = live.filter((r) => r.budget.categoryId !== null);
  const categoryBudgetedMinor = sumMinor(category.map((r) => r.status.availableMinor));
  const categorySpentMinor = sumMinor(category.map((r) => r.status.spentMinor));

  // Spending in budgeted categories (and their sub-categories) is covered;
  // what remains in each top-level category has no budget watching it.
  const scope = new Set<string>();
  for (const r of category) for (const id of descendantsOf(r.budget.categoryId!, w.categories)) scope.add(id);
  const breakdown = spendingByCategory(w.transactions, w.categories, month);
  const unbudgeted = breakdown.rows
    .filter((r) => !scope.has(r.categoryId))
    .map((r) => ({ ...r, spentMinor: r.spentMinor - sumMinor(r.children.filter((c) => scope.has(c.categoryId)).map((c) => c.spentMinor)) }))
    .filter((r) => r.spentMinor > 0)
    .sort((a, b) => b.spentMinor - a.spentMinor);

  return {
    today,
    month,
    rows,
    categoryBudgetedMinor,
    categorySpentMinor,
    categoryUtilisation: ratio(categorySpentMinor, categoryBudgetedMinor),
    overall: live.find((r) => r.budget.categoryId === null) ?? null,
    overCount: live.filter((r) => r.status.health === "over").length,
    watchCount: live.filter((r) => r.status.health === "watch").length,
    unbudgeted,
  };
}
