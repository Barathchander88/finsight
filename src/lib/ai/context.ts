/**
 * The analyst's context: a compact summary of FinSight's own calculations for
 * one user. This is the ONLY thing the AI provider would ever receive, so it is
 * built from computed figures alone: no transaction titles, notes, references,
 * tags, account numbers, institution names or email addresses.
 *
 * Every amount carries both a display string and its exact value in minor
 * units (paise), so an answer can quote the string and be checked against it.
 */
import { budgetStatus } from "@/lib/calculations/budgets";
import { cashPlan } from "@/lib/calculations/cash-plan";
import { cashNow, monthlySeries } from "@/lib/calculations/cash-flow";
import { spendingByCategory } from "@/lib/calculations/categories";
import { debtSummary } from "@/lib/calculations/debts";
import { emergencyCoverage, forecast, irregularMonthlyAverage, spendingBaseline } from "@/lib/calculations/forecast";
import { goalProgress } from "@/lib/calculations/goals";
import { expectedPayments } from "@/lib/calculations/income";
import { portfolio } from "@/lib/calculations/investments";
import { accountBalance, periodTotals } from "@/lib/calculations/ledger";
import { type DateRange, type IsoDate, addDays, endOfMonth, startOfMonth } from "@/lib/finance/dates";
import { formatMoney } from "@/lib/finance/money";
import { type Ratio, formatBasisPoints, formatRatio } from "@/lib/finance/ratio";
import { observations } from "@/lib/insights/observations";
import type { Workspace } from "@/lib/workspace/types";

/** An amount as shown to the reader, plus its exact value in minor units. */
export interface Figure {
  text: string;
  minor: number;
}

export interface PeriodSummary {
  label: string;
  start: IsoDate;
  end: IsoDate;
  income: Figure;
  expenses: Figure;
  netSavings: Figure;
  /** e.g. "21.4%", or null when there was no income. */
  savingsRate: string | null;
  pendingEntries: number;
}

export interface CategorySummary {
  name: string;
  spent: Figure;
  share: string | null;
  children: Array<{ name: string; spent: Figure }>;
}

export interface AnalystContext {
  today: IsoDate;
  currency: string;
  thisMonth: PeriodSummary;
  lastMonth: PeriodSummary;
  categoriesThisMonth: CategorySummary[];
  categoriesLastMonth: CategorySummary[];
  /** Every active expense category name (so "₹0 on X" can be answered). */
  knownCategories: string[];
  budgets: Array<{
    name: string;
    limit: Figure;
    spent: Figure;
    remaining: Figure;
    used: string | null;
    health: string;
    daysLeft: number | null;
    dailyAllowance: Figure | null;
  }>;
  upcomingBills: Array<{ title: string; date: IsoDate; amount: Figure }>;
  upcomingBillsTotal: Figure;
  expectedPay: Array<{ source: string; date: IsoDate; expected: Figure; received: Figure; status: string; daysLate: number }>;
  incomeSources: Array<{ name: string; frequency: string; nextDate: IsoDate | null; amount: Figure }>;
  goals: Array<{
    name: string;
    target: Figure;
    saved: Figure;
    progress: string | null;
    targetDate: IsoDate | null;
    neededPerMonth: Figure | null;
    status: string;
  }>;
  debts: {
    outstanding: Figure;
    monthlyObligation: Figure;
    items: Array<{ name: string; outstanding: Figure; rate: string | null; nextDue: IsoDate | null }>;
  };
  cash: { available: Figure; emergencyMonths: string | null; monthlySpendingAverage: Figure | null };
  forecast30: {
    expectedClosing: Figure;
    conservativeClosing: Figure;
    optimisticClosing: Figure;
    lowest: Figure;
    lowestDate: IsoDate;
    shortfallDate: IsoDate | null;
  } | null;
  investments: { invested: Figure; value: Figure; simpleReturn: string | null; holdings: number } | null;
  observations: Array<{ title: string; detail: string }>;
  /** What is missing or left out, in plain words. */
  dataNotes: string[];
}

function ratioText(r: Ratio, digits = 1): string | null {
  return formatRatio(r, digits);
}

export function buildAnalystContext(w: Workspace): AnalystContext {
  const { currency, today } = w.settings;
  const fig = (minor: number): Figure => ({ text: formatMoney(minor, currency), minor });
  const entries = w.transactions.filter((t) => !t.deleted);

  const thisMonthRange: DateRange = { start: startOfMonth(today), end: endOfMonth(today) };
  const lastMonthEnd = addDays(thisMonthRange.start, -1);
  const lastMonthRange: DateRange = { start: startOfMonth(lastMonthEnd), end: lastMonthEnd };
  const monthLabel = (d: IsoDate) =>
    new Date(`${d}T00:00:00Z`).toLocaleString("en-GB", { month: "long", year: "numeric", timeZone: "UTC" });

  const summary = (range: DateRange): PeriodSummary => {
    const t = periodTotals(entries, range);
    return {
      label: monthLabel(range.start),
      start: range.start,
      end: range.end,
      income: fig(t.incomeMinor),
      expenses: fig(t.expensesMinor),
      netSavings: fig(t.netSavingsMinor),
      savingsRate: ratioText(t.savingsRate),
      pendingEntries: t.pendingEntries,
    };
  };

  const categories = (range: DateRange): CategorySummary[] =>
    spendingByCategory(entries, w.categories, range).rows.map((r) => ({
      name: r.name,
      spent: fig(r.spentMinor),
      share: ratioText(r.share, 0),
      children: r.children.map((c) => ({ name: c.name, spent: fig(c.spentMinor) })),
    }));

  const budgets = w.budgets.map((b) => {
    const s = budgetStatus(b, entries, w.categories, today);
    return {
      name: b.name,
      limit: fig(s.availableMinor),
      spent: fig(s.spentMinor),
      remaining: fig(s.remainingMinor),
      used: ratioText(s.utilisation, 0),
      health: s.health,
      daysLeft: s.daysLeft,
      dailyAllowance: s.dailyAllowanceMinor === null ? null : fig(s.dailyAllowanceMinor),
    };
  });

  const activeRules = w.rules.filter((r) => r.isActive && r.status === "active");
  const activeSources = w.incomeSources.filter((s) => s.isActive);
  const plan = cashPlan({ start: today, end: addDays(today, 29) }, activeSources, activeRules);
  const bills = plan.events.filter((e) => e.kind === "commitment");

  const pay = expectedPayments(activeSources, w.incomeRecords, today);

  const goals = w.goals
    .filter((g) => g.status !== "archived")
    .map((g) => {
      const p = goalProgress(g, today);
      return {
        name: g.name,
        target: fig(g.targetMinor),
        saved: fig(g.currentMinor),
        progress: ratioText(p.progress, 0),
        targetDate: g.targetDate,
        neededPerMonth: p.requiredMonthlyMinor === null ? null : fig(p.requiredMonthlyMinor),
        status: p.status,
      };
    });

  const cardBalances = new Map(
    w.accounts.filter((a) => a.nature === "liability").map((a) => [a.id, accountBalance(a, entries).balanceMinor] as const),
  );
  const debt = debtSummary(w.liabilities, w.liabilityPayments, cardBalances, today);

  const liquid = cashNow(w.accounts, entries, currency);
  const series = monthlySeries(entries, addDays(thisMonthRange.start, -1), 6).filter((m) => m.expensesMinor > 0);
  const emergency = series.length
    ? emergencyCoverage(
        liquid,
        series.map((m) => m.expensesMinor),
      )
    : null;

  let forecast30: AnalystContext["forecast30"] = null;
  if (w.accounts.length > 0) {
    const irregular = new Set(activeSources.filter((s) => s.frequency === "irregular").map((s) => s.id));
    const salaryIds = new Set(activeSources.filter((s) => s.incomeType === "salary").map((s) => s.id));
    const f = forecast({
      today,
      horizonDays: 30,
      startingCashMinor: liquid,
      incomeSources: activeSources,
      rules: activeRules,
      baseline: spendingBaseline(entries, today),
      irregularMonthlyMinor: irregularMonthlyAverage(entries, irregular, new Set(), today),
      salarySourceIds: salaryIds,
    });
    forecast30 = {
      expectedClosing: fig(f.scenarios.expected.closingMinor),
      conservativeClosing: fig(f.scenarios.conservative.closingMinor),
      optimisticClosing: fig(f.scenarios.optimistic.closingMinor),
      lowest: fig(f.scenarios.expected.lowestMinor),
      lowestDate: f.scenarios.expected.lowestDate,
      shortfallDate: f.scenarios.expected.shortfallDate,
    };
  }

  const p = w.holdings.length ? portfolio(w.holdings, today) : null;

  const obs = observations({
    today,
    currency,
    period: { ...thisMonthRange, label: monthLabel(thisMonthRange.start) },
    previous: { ...lastMonthRange, label: monthLabel(lastMonthRange.start) },
    entries,
    categories: w.categories,
    budgets: w.budgets,
    expectedPay: pay,
    emergency,
    upcomingBills: { count: bills.length, totalMinor: bills.reduce((s, b) => s + b.amountMinor, 0), days: 30 },
  });

  const dataNotes: string[] = [];
  if (w.accounts.length === 0) dataNotes.push("No accounts have been added, so there are no balances or forecast.");
  if (entries.length === 0) dataNotes.push("No transactions have been recorded yet.");
  if (w.budgets.length === 0) dataNotes.push("No budgets have been set.");
  if (activeSources.length === 0) dataNotes.push("No income sources have been added.");
  const foreign = w.accounts.filter((a) => a.isActive && a.currency !== currency).length;
  if (foreign) dataNotes.push(`${foreign} account(s) in another currency are left out of totals.`);
  dataNotes.push("Pending transactions are not counted until they post. Transfers between accounts are not income or spending.");

  return {
    today,
    currency,
    thisMonth: summary(thisMonthRange),
    lastMonth: summary(lastMonthRange),
    categoriesThisMonth: categories(thisMonthRange),
    categoriesLastMonth: categories(lastMonthRange),
    knownCategories: w.categories.filter((c) => c.type === "expense" && !c.isArchived).map((c) => c.name),
    budgets,
    upcomingBills: bills.map((b) => ({ title: b.label, date: b.date, amount: fig(b.amountMinor) })),
    upcomingBillsTotal: fig(bills.reduce((s, b) => s + b.amountMinor, 0)),
    expectedPay: pay.map((x) => ({
      source: x.sourceName,
      date: x.date,
      expected: fig(x.expectedMinor),
      received: fig(x.receivedMinor),
      status: x.status,
      daysLate: x.daysLate,
    })),
    incomeSources: activeSources.map((s) => ({
      name: s.name,
      frequency: s.frequency,
      nextDate: s.nextExpectedDate,
      amount: fig(s.netAmountMinor),
    })),
    goals,
    debts: {
      outstanding: fig(debt.outstandingMinor),
      monthlyObligation: fig(debt.monthlyObligationMinor),
      items: debt.rows.map((r) => ({
        name: r.name,
        outstanding: fig(r.outstandingMinor),
        rate: r.interestRateBp === null ? null : formatBasisPoints(r.interestRateBp, 2),
        nextDue: r.nextDueDate,
      })),
    },
    cash: {
      available: fig(liquid),
      emergencyMonths: emergency && emergency.coverage.available ? (emergency.coverage.basisPoints / 10_000).toFixed(1) : null,
      monthlySpendingAverage: emergency ? fig(emergency.monthlyEssentialMinor) : null,
    },
    forecast30,
    investments: p
      ? { invested: fig(p.investedMinor), value: fig(p.valueMinor), simpleReturn: ratioText(p.simpleReturn), holdings: w.holdings.length }
      : null,
    observations: obs.map((o) => ({ title: o.title, detail: o.detail })),
    dataNotes,
  };
}
