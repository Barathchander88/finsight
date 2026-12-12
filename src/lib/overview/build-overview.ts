/**
 * Assembles the Overview dashboard from stored records.
 *
 * Pure: takes plain records and "today", returns display-ready figures. Every
 * figure carries a calculation slip so the UI can show exactly how it was made
 * (PRD §1.3 "every calculation must be explainable", §6.2 hover explanations).
 * Nothing here is hard-coded; an empty ledger produces empty states.
 */
import { type BudgetInput, budgetStatus } from "@/lib/calculations/budgets";
import { type CashPlan, cashPlan } from "@/lib/calculations/cash-plan";
import type { CategoryNode } from "@/lib/calculations/categories";
import { type GoalProgress, goalProgress } from "@/lib/calculations/goals";
import { accountBalance, periodTotals } from "@/lib/calculations/ledger";
import { type NetWorth, netWorth } from "@/lib/calculations/net-worth";
import type {
  AccountInput,
  GoalInput,
  HoldingInput,
  IncomeSourceInput,
  LedgerEntryInput,
  LiabilityInput,
  RecurringRuleInput,
} from "@/lib/calculations/types";
import { type DateRange, type IsoDate, addDays, endOfMonth, formatDate } from "@/lib/finance/dates";
import { sumMinor } from "@/lib/finance/money";
import { type Ratio, formatBasisPoints, percentChange } from "@/lib/finance/ratio";
import { type ResolvedPeriod, comparisonPeriod } from "@/lib/finance/periods";

export type SlipOp = "+" | "−" | "=" | "÷" | "×" | "";

export interface SlipLine {
  op: SlipOp;
  label: string;
  minor?: number;
  text?: string;
  muted?: boolean;
}

export interface CalcSlip {
  title: string;
  /** The formula in words. */
  formula: string;
  lines: SlipLine[];
  /** Where the numbers came from and what was left out. */
  basis: string[];
}

export type Tone = "positive" | "negative" | "neutral";

export interface Kpi {
  key: "income" | "expenses" | "netSavings" | "savingsRate" | "netWorth" | "remainingBudget";
  label: string;
  /** Minor units, or basis points for savingsRate. null = no figure (see emptyReason). */
  value: number | null;
  unit: "money" | "percent";
  previous: number | null;
  comparisonLabel: string;
  /** Change vs the comparison period, for money KPIs. */
  change: Ratio | null;
  /** Percentage-point change, for the savings rate (basis points). */
  pointChange: number | null;
  /** Whether "up" is good for this figure. */
  upIsGood: boolean;
  emptyReason: string | null;
  slip: CalcSlip;
}

export interface AccountSummary {
  id: string;
  name: string;
  type: AccountInput["type"];
  nature: AccountInput["nature"];
  balanceMinor: number;
  openingMinor: number;
  openingDate: IsoDate;
  entries: number;
}

export interface OverviewInput {
  today: IsoDate;
  currency: string;
  period: ResolvedPeriod;
  accounts: readonly AccountInput[];
  entries: readonly LedgerEntryInput[];
  holdings: readonly HoldingInput[];
  liabilities: readonly LiabilityInput[];
  incomeSources: readonly IncomeSourceInput[];
  rules: readonly RecurringRuleInput[];
  goals: readonly GoalInput[];
  budgetsConfigured?: number;
  /** Budgets and categories, when budgets are set: fills "Remaining budget". */
  budgets?: readonly BudgetInput[];
  categories?: readonly CategoryNode[];
}

export interface OverviewData {
  today: IsoDate;
  currency: string;
  period: ResolvedPeriod;
  comparison: DateRange & { label: string };
  kpis: Kpi[];
  netWorth: NetWorth;
  netWorthSlip: CalcSlip;
  accounts: AccountSummary[];
  /** Next 30 days of scheduled money. */
  upcoming: CashPlan;
  /** Today → end of this month. */
  restOfMonth: CashPlan;
  restOfMonthSlip: CalcSlip;
  /** Cash now + expected income − scheduled commitments, at month end. */
  monthEnd: { date: IsoDate; cashNowMinor: number; projectedMinor: number; owedOnCardsMinor: number };
  goals: Array<{ goal: GoalInput; progress: GoalProgress }>;
  counts: {
    accounts: number;
    incomeSources: number;
    commitments: number;
    goals: number;
    postedEntries: number;
  };
  isEmpty: boolean;
}

function change(current: number, previous: number | null): Ratio | null {
  return previous === null ? null : percentChange(current, previous);
}

export function buildOverview(input: OverviewInput): OverviewData {
  const { today, period, currency } = input;
  const comparison = comparisonPeriod(period);
  const liveEntries = input.entries.filter((e) => !e.deleted);
  const posted = liveEntries.filter((e) => e.status === "posted");

  const current = periodTotals(liveEntries, period);
  const previous = periodTotals(liveEntries, comparison);
  const hasPrevious = posted.some((e) => e.date >= comparison.start && e.date <= comparison.end);
  const hasCurrent = current.countedEntries > 0;
  const periodText = `${formatDate(period.start)} – ${formatDate(period.end)}`;
  const noLedger = posted.length === 0;
  const ledgerEmptyReason = noLedger ? "No transactions recorded yet" : "Nothing posted in this period";

  const excluded = [
    current.transferEntries > 0
      ? `${current.transferEntries} transfer${current.transferEntries === 1 ? "" : "s"} between your own accounts left out`
      : "Transfers between your own accounts are never counted",
    current.pendingEntries > 0
      ? `${current.pendingEntries} pending entr${current.pendingEntries === 1 ? "y" : "ies"} left out until posted`
      : "Pending entries are left out until posted",
  ];

  const incomeKpi: Kpi = {
    key: "income",
    label: "Total income",
    value: hasCurrent ? current.incomeMinor : null,
    unit: "money",
    previous: hasPrevious ? previous.incomeMinor : null,
    comparisonLabel: comparison.label,
    change: hasCurrent ? change(current.incomeMinor, hasPrevious ? previous.incomeMinor : null) : null,
    pointChange: null,
    upIsGood: true,
    emptyReason: hasCurrent ? null : ledgerEmptyReason,
    slip: {
      title: "Total income",
      formula: "Sum of posted income dated in the period",
      lines: [{ op: "=", label: `Posted income · ${period.label}`, minor: current.incomeMinor }],
      basis: [periodText, ...excluded, "Expected pay is counted only once it is recorded as received"],
    },
  };

  const expensesKpi: Kpi = {
    key: "expenses",
    label: "Total expenses",
    value: hasCurrent ? current.expensesMinor : null,
    unit: "money",
    previous: hasPrevious ? previous.expensesMinor : null,
    comparisonLabel: comparison.label,
    change: hasCurrent ? change(current.expensesMinor, hasPrevious ? previous.expensesMinor : null) : null,
    pointChange: null,
    upIsGood: false,
    emptyReason: hasCurrent ? null : ledgerEmptyReason,
    slip: {
      title: "Total expenses",
      formula: "Posted spending − refunds",
      lines: [
        { op: "", label: "Posted spending", minor: current.grossExpensesMinor },
        { op: "−", label: "Refunds", minor: current.refundsMinor },
        { op: "=", label: "Total expenses", minor: current.expensesMinor },
      ],
      basis: [periodText, ...excluded, "Card payments are transfers, so a card purchase is counted once"],
    },
  };

  const savingsKpi: Kpi = {
    key: "netSavings",
    label: "Net savings",
    value: hasCurrent ? current.netSavingsMinor : null,
    unit: "money",
    previous: hasPrevious ? previous.netSavingsMinor : null,
    comparisonLabel: comparison.label,
    change: hasCurrent ? change(current.netSavingsMinor, hasPrevious ? previous.netSavingsMinor : null) : null,
    pointChange: null,
    upIsGood: true,
    emptyReason: hasCurrent ? null : ledgerEmptyReason,
    slip: {
      title: "Net savings",
      formula: "Total income − total expenses",
      lines: [
        { op: "", label: "Total income", minor: current.incomeMinor },
        { op: "−", label: "Total expenses", minor: current.expensesMinor },
        { op: "=", label: "Net savings", minor: current.netSavingsMinor },
      ],
      basis: [periodText, "Money moved into a savings goal stays yours, so it is not spending"],
    },
  };

  const rate = current.savingsRate;
  const prevRate = previous.savingsRate;
  const rateKpi: Kpi = {
    key: "savingsRate",
    label: "Savings rate",
    value: hasCurrent && rate.available ? rate.basisPoints : null,
    unit: "percent",
    previous: hasPrevious && prevRate.available ? prevRate.basisPoints : null,
    comparisonLabel: comparison.label,
    change: null,
    pointChange: hasCurrent && hasPrevious && rate.available && prevRate.available ? rate.basisPoints - prevRate.basisPoints : null,
    upIsGood: true,
    emptyReason: !hasCurrent ? ledgerEmptyReason : rate.available ? null : "No income in this period to measure against",
    slip: {
      title: "Savings rate",
      formula: "Net savings ÷ total income × 100",
      lines: [
        { op: "", label: "Net savings", minor: current.netSavingsMinor },
        { op: "÷", label: "Total income", minor: current.incomeMinor },
        {
          op: "=",
          label: "Savings rate",
          text: rate.available ? formatBasisPoints(rate.basisPoints, 1) : "Not available",
        },
      ],
      basis: [periodText, "With no income the rate is shown as not available rather than 0% or infinity"],
    },
  };

  const worth = netWorth({
    baseCurrency: currency,
    accounts: input.accounts,
    entries: liveEntries,
    holdings: input.holdings,
    liabilities: input.liabilities,
    asOf: today,
  });
  const earlierWorth = netWorth({
    baseCurrency: currency,
    accounts: input.accounts,
    entries: liveEntries,
    holdings: input.holdings,
    liabilities: input.liabilities,
    asOf: comparison.end,
  });
  const hasAnyPosition = worth.assets.length + worth.liabilities.length > 0;
  const hasEarlierPosition = comparison.end < today && input.accounts.some((a) => a.isActive && a.openingBalanceDate <= comparison.end);

  const netWorthSlip: CalcSlip = {
    title: "Net worth",
    formula: "Everything you own − everything you owe",
    lines: [
      ...worth.assets.map((a): SlipLine => ({ op: "+", label: a.label, minor: a.amountMinor, muted: Boolean(a.note) })),
      ...worth.liabilities.map((l): SlipLine => ({ op: "−", label: l.label, minor: l.amountMinor })),
      { op: "=", label: "Net worth", minor: worth.netWorthMinor },
    ],
    basis: [
      `As of ${formatDate(today)}: opening balances plus posted entries since`,
      ...worth.notes,
      "Savings goals are not added: they earmark money you already hold",
    ],
  };

  const netWorthKpi: Kpi = {
    key: "netWorth",
    label: "Net worth",
    value: hasAnyPosition ? worth.netWorthMinor : null,
    unit: "money",
    previous: hasEarlierPosition ? earlierWorth.netWorthMinor : null,
    comparisonLabel: `end of ${comparison.label}`,
    change: hasAnyPosition && hasEarlierPosition ? change(worth.netWorthMinor, earlierWorth.netWorthMinor) : null,
    pointChange: null,
    upIsGood: true,
    emptyReason: hasAnyPosition ? null : "Add an account to see your position",
    slip: netWorthSlip,
  };

  const budgetKpi = remainingBudgetKpi(input, liveEntries, comparison.label);

  const accounts: AccountSummary[] = input.accounts
    .filter((a) => a.isActive)
    .map((account) => {
      const balance = accountBalance(account, liveEntries, today);
      return {
        id: account.id,
        name: account.name,
        type: account.type,
        nature: account.nature,
        balanceMinor: balance.balanceMinor,
        openingMinor: account.openingBalanceMinor,
        openingDate: account.openingBalanceDate,
        entries: posted.filter((e) => e.accountId === account.id && e.date > account.openingBalanceDate).length,
      };
    })
    .sort((a, b) => (a.nature === b.nature ? b.balanceMinor - a.balanceMinor : a.nature === "asset" ? -1 : 1));

  const upcoming = cashPlan({ start: today, end: addDays(today, 29) }, input.incomeSources, input.rules);
  const restOfMonth = cashPlan({ start: today, end: endOfMonth(today) }, input.incomeSources, input.rules);

  // Money you can reach now: asset account balances in the base currency.
  // Investments are left out (not spendable cash) and card balances are not
  // deducted unless their payment is entered as a commitment.
  const cashAccounts = worth.assets.filter((line) => line.kind === "account");
  const cashNowMinor = sumMinor(cashAccounts.map((line) => line.amountMinor));
  const projectedMinor = cashNowMinor + restOfMonth.uncommittedMinor;
  const owedOnCards = sumMinor(worth.liabilities.filter((line) => line.kind === "account").map((line) => line.amountMinor));
  const monthEnd = endOfMonth(today);

  const restOfMonthSlip: CalcSlip = {
    title: `Projected on ${formatDate(monthEnd)}`,
    formula: "Cash in your accounts now + expected income − scheduled commitments, to month end",
    lines: [
      { op: "", label: `Cash in ${cashAccounts.length} account${cashAccounts.length === 1 ? "" : "s"} now`, minor: cashNowMinor },
      { op: "+", label: "Expected income", minor: restOfMonth.expectedIncomeMinor },
      { op: "−", label: "Scheduled commitments", minor: restOfMonth.scheduledOutflowMinor },
      { op: "=", label: "Projected at month end", minor: projectedMinor },
    ],
    basis: [
      `${formatDate(today)} – ${formatDate(monthEnd)}`,
      "A forecast from your pay schedules and commitments, not money received",
      "Investments are not counted as spendable cash",
      ...(owedOnCards > 0 ? ["Card balances owed are not deducted unless you add their payment as a commitment"] : []),
      ...(restOfMonth.irregularSources.length > 0 ? [`Not projected (no fixed schedule): ${restOfMonth.irregularSources.join(", ")}`] : []),
      ...(restOfMonth.skipped.length > 0 ? [`Could not project: ${restOfMonth.skipped.join(", ")}`] : []),
    ],
  };

  const goals = input.goals.map((goal) => ({ goal, progress: goalProgress(goal, today) }));
  const activeRules = input.rules.filter((r) => r.isActive);

  return {
    today,
    currency,
    period,
    comparison,
    kpis: [incomeKpi, expensesKpi, savingsKpi, rateKpi, netWorthKpi, budgetKpi],
    netWorth: worth,
    netWorthSlip,
    accounts,
    upcoming,
    restOfMonth,
    restOfMonthSlip,
    monthEnd: { date: monthEnd, cashNowMinor, projectedMinor, owedOnCardsMinor: owedOnCards },
    goals,
    counts: {
      accounts: accounts.length,
      incomeSources: input.incomeSources.filter((s) => s.isActive).length,
      commitments: activeRules.length,
      goals: input.goals.length,
      postedEntries: posted.length,
    },
    isEmpty: accounts.length === 0 && input.incomeSources.length === 0 && activeRules.length === 0 && input.goals.length === 0 && noLedger,
  };
}

/**
 * Remaining budget today. An all-spending budget, when there is one, is the
 * answer; otherwise the category budgets are added up. Each budget uses its
 * own current window (weekly, monthly, custom…) with any rollover.
 */
function remainingBudgetKpi(input: OverviewInput, entries: readonly LedgerEntryInput[], comparisonLabel: string): Kpi {
  const base: Omit<Kpi, "value" | "emptyReason" | "slip"> = {
    key: "remainingBudget",
    label: "Remaining budget",
    unit: "money",
    previous: null,
    comparisonLabel,
    change: null,
    pointChange: null,
    upIsGood: true,
  };
  const statuses = (input.budgets ?? [])
    .map((b) => ({ budget: b, status: budgetStatus(b, entries, input.categories ?? [], input.today) }))
    .filter((x) => x.status.window !== null);
  if (statuses.length === 0) {
    return {
      ...base,
      value: null,
      emptyReason: input.budgets?.length ? "No budget covers today" : "No budgets set for this period",
      slip: {
        title: "Remaining budget",
        formula: "Budgeted amount (plus any rollover) − eligible spending in the budget's categories",
        lines: [],
        basis: ["Set a budget on the Budgets page to see what's left."],
      },
    };
  }
  const overall = statuses.find((x) => x.budget.categoryId === null);
  const used = overall ? [overall] : statuses;
  const available = sumMinor(used.map((x) => x.status.availableMinor));
  const spent = sumMinor(used.map((x) => x.status.spentMinor));
  return {
    ...base,
    value: available - spent,
    emptyReason: null,
    slip: {
      title: "Remaining budget",
      formula: "Budgeted amount (plus any rollover) − eligible spending in the budget's categories",
      lines: [
        { op: "", label: overall ? `${overall.budget.name} budget` : `${used.length} category budgets`, minor: available },
        { op: "−", label: "Spent so far", minor: spent },
        { op: "=", label: "Remaining", minor: available - spent },
      ],
      basis: [
        overall ? "Your all-spending budget is used; category budgets sit inside it." : "Category budgets added together.",
        "Refunds reduce spending; transfers and pending entries are left out.",
      ],
    },
  };
}
