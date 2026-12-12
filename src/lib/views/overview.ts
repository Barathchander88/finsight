/**
 * The Overview built from a workspace: the Phase 1 dashboard figures plus the
 * charts and widgets added with the modules (income vs expenses, spending by
 * category, savings growth, budget alerts, recent entries, investments and
 * debts, computed observations). Pure: preview and live run the same code.
 */
import { budgetStatus } from "@/lib/calculations/budgets";
import { cashPlan } from "@/lib/calculations/cash-plan";
import { cashNow, monthlySeries } from "@/lib/calculations/cash-flow";
import { spendingByCategory } from "@/lib/calculations/categories";
import { debtSummary } from "@/lib/calculations/debts";
import { emergencyCoverage } from "@/lib/calculations/forecast";
import { expectedPayments } from "@/lib/calculations/income";
import { portfolio } from "@/lib/calculations/investments";
import { accountBalance } from "@/lib/calculations/ledger";
import type { Transaction } from "@/lib/data/rows";
import { addDays, type IsoDate } from "@/lib/finance/dates";
import { comparisonPeriod, type ResolvedPeriod } from "@/lib/finance/periods";
import type { Ratio } from "@/lib/finance/ratio";
import { type Observation, observations } from "@/lib/insights/observations";
import { buildOverview, type OverviewData } from "@/lib/overview/build-overview";
import { appHref, type Workspace } from "@/lib/workspace/types";

export interface OverviewExtras {
  months: Array<{ label: string; income: number; expenses: number; net: number; cumulativeNet: number }>;
  spending: {
    totalMinor: number;
    slices: Array<{ id: string; label: string; minor: number; shareBp: number; href: string }>;
  };
  budgets: Array<{ id: string; name: string; bp: number; spentMinor: number; availableMinor: number; health: string; markerBp: number }>;
  recent: Transaction[];
  investments: { valueMinor: number; investedMinor: number; simpleReturn: Ratio; count: number } | null;
  debts: { outstandingMinor: number; monthlyObligationMinor: number; count: number } | null;
  observations: Observation[];
}

/** A copy with no records, for the preview's "new account" state. */
export function emptyWorkspace(w: Workspace): Workspace {
  return {
    ...w,
    user: { ...w.user, name: null },
    accounts: [],
    transactions: [],
    incomeSources: [],
    incomeRecords: [],
    rules: [],
    occurrences: [],
    budgets: [],
    goals: [],
    contributions: [],
    liabilities: [],
    liabilityPayments: [],
    holdings: [],
    importBatches: [],
    notifications: [],
  };
}

export function overviewData(w: Workspace, period: ResolvedPeriod): OverviewData {
  return buildOverview({
    today: w.settings.today,
    currency: w.settings.currency,
    period,
    accounts: w.accounts,
    entries: w.transactions,
    holdings: w.holdings,
    liabilities: w.liabilities,
    incomeSources: w.incomeSources,
    rules: w.rules,
    goals: w.goals.filter((g) => g.status !== "archived"),
    budgets: w.budgets,
    categories: w.categories,
    budgetsConfigured: w.budgets.length,
  });
}

function txLink(w: Workspace, params: Record<string, string>): string {
  return appHref(w.mode, `/transactions?${new URLSearchParams(params).toString()}`);
}

export function overviewExtras(w: Workspace, period: ResolvedPeriod): OverviewExtras {
  const today: IsoDate = w.settings.today;
  const live = w.transactions.filter((t) => !t.deleted);
  const series = monthlySeries(live, today, 6);

  const breakdown = spendingByCategory(live, w.categories, period);
  const slices = breakdown.rows.map((r) => ({
    id: r.categoryId,
    label: r.name,
    minor: r.spentMinor,
    shareBp: r.share.available ? r.share.basisPoints : 0,
    href: txLink(w, { category: r.categoryId, from: period.start, to: period.end, type: "expense" }),
  }));

  const activeBudgets = w.budgets;
  const budgets = activeBudgets
    .map((b) => ({ b, s: budgetStatus(b, live, w.categories, today) }))
    .filter((x) => x.s.window !== null)
    .sort((a, b) => b.s.barBp - a.s.barBp)
    .slice(0, 4)
    .map(({ b, s }) => ({
      id: b.id,
      name: b.name,
      bp: s.barBp,
      spentMinor: s.spentMinor,
      availableMinor: s.availableMinor,
      health: s.health,
      markerBp: b.alertThresholdPercent * 100,
    }));

  const recent = live
    .filter((t) => t.status === "posted")
    .sort((a, b) => (a.date === b.date ? b.createdAt.localeCompare(a.createdAt) : b.date.localeCompare(a.date)))
    .slice(0, 6);

  const pf = w.holdings.length ? portfolio(w.holdings, today) : null;
  const cardBalances = new Map(w.accounts.filter((a) => a.nature === "liability").map((a) => [a.id, accountBalance(a, live).balanceMinor]));
  const activeDebts = w.liabilities.filter((l) => l.outstandingMinor > 0 || l.linkedAccountId !== null);
  const ds = activeDebts.length ? debtSummary(activeDebts, w.liabilityPayments, cardBalances, today) : null;

  // Observations: fixed rules over the same figures, labelled "not AI" in the UI.
  const previous = comparisonPeriod(period);
  const completeMonths = series
    .slice(0, -1)
    .filter((m) => m.expensesMinor > 0)
    .slice(-3);
  const liquid = cashNow(w.accounts, live, w.settings.currency, today);
  const bills = cashPlan(
    { start: today, end: addDays(today, 6) },
    [],
    w.rules.filter((r) => r.isActive),
  );
  const obs = observations({
    today,
    currency: w.settings.currency,
    period,
    previous,
    entries: live,
    categories: w.categories,
    budgets: activeBudgets,
    expectedPay: expectedPayments(
      w.incomeSources.filter((s) => s.isActive),
      w.incomeRecords,
      today,
    ),
    emergency: completeMonths.length
      ? emergencyCoverage(
          liquid,
          completeMonths.map((m) => m.expensesMinor),
        )
      : null,
    upcomingBills: { count: bills.events.length, totalMinor: bills.scheduledOutflowMinor, days: 7 },
  }).map((o) => ({ ...o, href: appHref(w.mode, o.href) }));

  return {
    months: series.map((m) => ({
      label: m.label,
      income: m.incomeMinor,
      expenses: m.expensesMinor,
      net: m.netMinor,
      cumulativeNet: m.cumulativeNetMinor,
    })),
    spending: { totalMinor: breakdown.totalMinor, slices },
    budgets,
    recent,
    investments: pf
      ? { valueMinor: pf.valueMinor, investedMinor: pf.investedMinor, simpleReturn: pf.simpleReturn, count: w.holdings.length }
      : null,
    debts: ds
      ? { outstandingMinor: ds.outstandingMinor, monthlyObligationMinor: ds.monthlyObligationMinor, count: activeDebts.length }
      : null,
    observations: obs,
  };
}
