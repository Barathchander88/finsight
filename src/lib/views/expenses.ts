/**
 * The Expenses module's figures, computed from a workspace for one period.
 * Spending = posted expenses − posted refunds, by category (PRD §10).
 */
import { type CategoryBreakdown, spendingByCategory, UNCATEGORISED_ID } from "@/lib/calculations/categories";
import { type MonthPoint, monthlySeries } from "@/lib/calculations/cash-flow";
import type { Category } from "@/lib/data/rows";
import { type DateRange, minDate, rangeLengthInDays } from "@/lib/finance/dates";
import { comparisonPeriod, type ResolvedPeriod } from "@/lib/finance/periods";
import { percentChange, type Ratio } from "@/lib/finance/ratio";
import { filtersToParams } from "@/lib/transactions/query";
import type { Workspace } from "@/lib/workspace/types";

export interface CategoryRow {
  categoryId: string;
  name: string;
  colour: string | null;
  spentMinor: number;
  shareBp: number | null;
  previousMinor: number;
  change: Ratio;
  entryCount: number;
  children: Array<{ categoryId: string; name: string; spentMinor: number; href: string }>;
  href: string;
}

export interface ExpensesModel {
  period: ResolvedPeriod;
  previous: DateRange & { label: string };
  totalMinor: number;
  previousTotalMinor: number;
  change: Ratio;
  /** Average spend per day over the elapsed part of the period. */
  dailyAverageMinor: number;
  elapsedDays: number;
  rows: CategoryRow[];
  uncategorisedMinor: number;
  months: MonthPoint[];
  breakdown: CategoryBreakdown;
  hasAnySpending: boolean;
}

/** Link to the transactions behind a category figure in a date range. */
export function categoryTransactionsHref(categoryId: string, range: DateRange): string {
  const p = filtersToParams({ category: categoryId, from: range.start, to: range.end });
  return `/transactions?${p.toString()}`;
}

export function expensesModel(w: Workspace, period: ResolvedPeriod, months = 6): ExpensesModel {
  const today = w.settings.today;
  const breakdown = spendingByCategory(w.transactions, w.categories, period);
  const prevRange = comparisonPeriod(period);
  const previous = spendingByCategory(w.transactions, w.categories, prevRange);
  const prevById = new Map(previous.rows.map((r) => [r.categoryId, r.spentMinor]));

  const rows: CategoryRow[] = breakdown.rows.map((r) => {
    const previousMinor = prevById.get(r.categoryId) ?? 0;
    return {
      categoryId: r.categoryId,
      name: r.name,
      colour: r.colour,
      spentMinor: r.spentMinor,
      shareBp: r.share.available ? r.share.basisPoints : null,
      previousMinor,
      change: percentChange(r.spentMinor, previousMinor),
      entryCount: r.entryCount,
      children: r.children.map((c) => ({ ...c, href: categoryTransactionsHref(c.categoryId, period) })),
      href: categoryTransactionsHref(r.categoryId, period),
    };
  });
  // Categories that had spending last period but none now still belong in the comparison.
  for (const p of previous.rows) {
    if (rows.some((r) => r.categoryId === p.categoryId) || p.spentMinor <= 0) continue;
    rows.push({
      categoryId: p.categoryId,
      name: p.name,
      colour: p.colour,
      spentMinor: 0,
      shareBp: 0,
      previousMinor: p.spentMinor,
      change: percentChange(0, p.spentMinor),
      entryCount: 0,
      children: [],
      href: categoryTransactionsHref(p.categoryId, period),
    });
  }

  const elapsedEnd = minDate(period.end, today);
  const elapsedDays = elapsedEnd < period.start ? 0 : rangeLengthInDays({ start: period.start, end: elapsedEnd });
  const seriesEnd = minDate(period.end, today);

  return {
    period,
    previous: prevRange,
    totalMinor: breakdown.totalMinor,
    previousTotalMinor: previous.totalMinor,
    change: percentChange(breakdown.totalMinor, previous.totalMinor),
    dailyAverageMinor: elapsedDays > 0 ? Math.round(breakdown.totalMinor / elapsedDays) : 0,
    elapsedDays,
    rows,
    uncategorisedMinor: breakdown.rows.find((r) => r.categoryId === UNCATEGORISED_ID)?.spentMinor ?? 0,
    months: monthlySeries(w.transactions, seriesEnd, months),
    breakdown,
    hasAnySpending: w.transactions.some((t) => !t.deleted && t.type === "expense"),
  };
}

export interface ManagedCategory {
  id: string;
  name: string;
  type: "expense" | "income";
  colour: string | null;
  isArchived: boolean;
  isDefault: boolean;
  entries: number;
  children: ManagedCategory[];
}

/** Categories as a two-level tree with how many entries use each, for the category manager. */
export function categoryTree(
  categories: readonly Category[],
  transactions: Workspace["transactions"],
  type: "expense" | "income",
): ManagedCategory[] {
  const uses = new Map<string, number>();
  for (const t of transactions) if (!t.deleted && t.categoryId) uses.set(t.categoryId, (uses.get(t.categoryId) ?? 0) + 1);
  const node = (c: Category): ManagedCategory => ({
    id: c.id,
    name: c.name,
    type: c.type,
    colour: c.colour,
    isArchived: c.isArchived,
    isDefault: c.isDefault,
    entries: uses.get(c.id) ?? 0,
    children: [],
  });
  const ofType = categories.filter((c) => c.type === type);
  const parents = ofType.filter((c) => !c.parentId).sort((a, b) => a.name.localeCompare(b.name));
  return parents.map((p) => ({
    ...node(p),
    children: ofType
      .filter((c) => c.parentId === p.id)
      .sort((a, b) => a.name.localeCompare(b.name))
      .map(node),
  }));
}
