/**
 * Reports (PRD §15): one document model for every report type, rendered on
 * screen, printed to PDF and exported to CSV from the same data. Every report
 * states its period, its comparison period, when it was generated and how its
 * figures were calculated.
 */
import { budgetStatus, budgetWindow } from "@/lib/calculations/budgets";
import { cashFlowStatement, monthlySeries } from "@/lib/calculations/cash-flow";
import { spendingByCategory, UNCATEGORISED_ID } from "@/lib/calculations/categories";
import { debtSummary } from "@/lib/calculations/debts";
import { expectedVsReceived, payHistory } from "@/lib/calculations/income";
import { portfolio } from "@/lib/calculations/investments";
import { accountBalance, periodTotals } from "@/lib/calculations/ledger";
import { netWorth } from "@/lib/calculations/net-worth";
import { type DateRange, type IsoDate, addDays, formatDate, inRange, minDate, monthIndex, rangeLengthInDays } from "@/lib/finance/dates";
import { sumMinor } from "@/lib/finance/money";
import { comparisonPeriod, type ResolvedPeriod } from "@/lib/finance/periods";
import { type Ratio, percentChange, ratio } from "@/lib/finance/ratio";
import type { Workspace } from "@/lib/workspace/types";

export const REPORT_TYPES = [
  { id: "statement", label: "Statement", description: "Income, spending, savings and cash flow for the period" },
  { id: "income", label: "Income", description: "What you earned, by source, against what was expected" },
  { id: "expense", label: "Expenses", description: "Where the money went, by category and merchant" },
  { id: "savings", label: "Savings", description: "What you kept each month and your savings rate" },
  { id: "budget", label: "Budgets", description: "Each budget against its limit, period by period" },
  { id: "cash-flow", label: "Cash flow", description: "Opening cash, money in, money out and closing cash" },
  { id: "net-worth", label: "Net worth", description: "Assets and liabilities at the end of the period" },
  { id: "investment", label: "Investments", description: "Holdings, allocation and simple return" },
  { id: "debt", label: "Debts", description: "Outstanding balances and repayments" },
] as const;

export type ReportType = (typeof REPORT_TYPES)[number]["id"];

export function isReportType(value: unknown): value is ReportType {
  return REPORT_TYPES.some((r) => r.id === value);
}

export type CellValue = string | number | null;
export type ColumnUnit = "text" | "money" | "percent" | "count" | "date";

export interface ReportColumn {
  key: string;
  label: string;
  unit: ColumnUnit;
}

export interface ReportTable {
  columns: ReportColumn[];
  rows: Array<Record<string, CellValue>>;
  total?: Record<string, CellValue>;
}

export interface ReportChart {
  kind: "bars" | "line";
  /** Column key for the x axis. */
  x: string;
  series: Array<{ key: string; label: string }>;
}

export interface ReportSection {
  id: string;
  title: string;
  description?: string;
  chart?: ReportChart;
  table: ReportTable;
  empty?: string;
}

export interface ReportMetric {
  label: string;
  unit: "money" | "percent" | "count";
  value: number | null;
  previous?: number | null;
  change?: Ratio | null;
  /** Points change for percentages (basis points). */
  pointChange?: number | null;
  upIsGood?: boolean;
}

export interface ReportDocument {
  type: ReportType;
  title: string;
  description: string;
  period: DateRange & { label: string };
  comparison: DateRange & { label: string };
  generatedAt: string;
  currency: string;
  metrics: ReportMetric[];
  sections: ReportSection[];
  notes: string[];
}

const money = (key: string, label: string): ReportColumn => ({ key, label, unit: "money" });
const text = (key: string, label: string): ReportColumn => ({ key, label, unit: "text" });
const pct = (key: string, label: string): ReportColumn => ({ key, label, unit: "percent" });
const date = (key: string, label: string): ReportColumn => ({ key, label, unit: "date" });
const count = (key: string, label: string): ReportColumn => ({ key, label, unit: "count" });

const bp = (r: Ratio | null | undefined): number | null => (r?.available ? r.basisPoints : null);

function metric(label: string, value: number | null, previous: number | null, upIsGood = true): ReportMetric {
  return {
    label,
    unit: "money",
    value,
    previous,
    change: value !== null && previous !== null ? percentChange(value, previous) : null,
    upIsGood,
  };
}

/** Months covered by a range, capped at 24 for trend tables. */
function monthsIn(range: DateRange): number {
  return Math.min(monthIndex(range.end) - monthIndex(range.start) + 1, 24);
}

function monthlyTable(w: Workspace, range: DateRange) {
  const series = monthlySeries(w.transactions, range.end, monthsIn(range)).map((m) => ({
    ...m,
    range: { start: m.range.start < range.start ? range.start : m.range.start, end: minDate(m.range.end, range.end) },
  }));
  return series.map((m) => {
    const t = periodTotals(w.transactions, m.range);
    return {
      month: m.label,
      income: t.incomeMinor,
      expenses: t.expensesMinor,
      net: t.netSavingsMinor,
      rate: bp(t.savingsRate),
    };
  });
}

function categoryTable(w: Workspace, period: DateRange, previous: DateRange): ReportTable {
  const now = spendingByCategory(w.transactions, w.categories, period);
  const before = spendingByCategory(w.transactions, w.categories, previous);
  const prev = new Map(before.rows.map((r) => [r.categoryId, r.spentMinor]));
  return {
    columns: [
      text("category", "Category"),
      money("spent", "This period"),
      money("previous", "Previous"),
      pct("change", "Change"),
      pct("share", "Share"),
    ],
    rows: now.rows.map((r) => ({
      category: r.name,
      spent: r.spentMinor,
      previous: prev.get(r.categoryId) ?? 0,
      change: bp(percentChange(r.spentMinor, prev.get(r.categoryId) ?? 0)),
      share: bp(r.share),
      id: r.categoryId === UNCATEGORISED_ID ? "uncategorised" : r.categoryId,
    })),
    total: {
      category: "Total",
      spent: now.totalMinor,
      previous: before.totalMinor,
      change: bp(percentChange(now.totalMinor, before.totalMinor)),
      share: 10_000,
    },
  };
}

function incomeBySource(w: Workspace, range: DateRange): ReportTable {
  const names = new Map(w.incomeSources.map((s) => [s.id, s.name]));
  const catNames = new Map(w.categories.map((c) => [c.id, c.name]));
  const buckets = new Map<string, { label: string; amounts: number[] }>();
  for (const t of w.transactions) {
    if (t.deleted || t.status !== "posted" || t.type !== "income" || !inRange(t.date, range)) continue;
    const key = t.incomeSourceId ? `s:${t.incomeSourceId}` : t.categoryId ? `c:${t.categoryId}` : "other";
    const label = t.incomeSourceId
      ? (names.get(t.incomeSourceId) ?? "Income source")
      : t.categoryId
        ? (catNames.get(t.categoryId) ?? "Income")
        : "Uncategorised income";
    const b = buckets.get(key) ?? { label, amounts: [] };
    b.amounts.push(t.amountMinor);
    buckets.set(key, b);
  }
  const rows = [...buckets.values()].map((b) => ({ source: b.label, received: sumMinor(b.amounts), payments: b.amounts.length }));
  const total = sumMinor(rows.map((r) => r.received));
  return {
    columns: [text("source", "Source"), money("received", "Received"), count("payments", "Payments"), pct("share", "Share")],
    rows: rows.sort((a, b) => b.received - a.received).map((r) => ({ ...r, share: bp(ratio(r.received, total)) })),
    total: { source: "Total", received: total, payments: sumMinor(rows.map((r) => r.payments)), share: 10_000 },
  };
}

function cashFlowTable(w: Workspace, range: DateRange): { table: ReportTable; closing: number; opening: number } {
  const cf = cashFlowStatement(w.accounts, w.transactions, range, w.settings.currency);
  const rows: Array<Record<string, CellValue>> = [
    { line: "Opening cash", amount: cf.openingMinor },
    { line: "+ Income received", amount: cf.inflows.incomeMinor },
    { line: "+ Refunds", amount: cf.inflows.refundsMinor },
    { line: "+ Transfers in", amount: cf.inflows.transfersInMinor },
    { line: "+ Adjustments in", amount: cf.inflows.adjustmentsInMinor },
    { line: "+ Accounts opened in the period", amount: cf.inflows.newAccountsMinor },
    { line: "− Spending paid from cash", amount: cf.outflows.expensesMinor },
    { line: "− Transfers out (card bills, loans, own accounts)", amount: cf.outflows.transfersOutMinor },
    { line: "− Adjustments out", amount: cf.outflows.adjustmentsOutMinor },
  ].filter((r) => r.line === "Opening cash" || r.amount !== 0);
  return {
    table: { columns: [text("line", "Line"), money("amount", "Amount")], rows, total: { line: "Closing cash", amount: cf.closingMinor } },
    closing: cf.closingMinor,
    opening: cf.openingMinor,
  };
}

const COMMON_NOTES = [
  "Only posted transactions count. Pending entries, transfers between your own accounts and balance adjustments are never income or spending.",
  "Refunds reduce spending in the period they are posted. Paying a credit-card bill is a transfer; the purchases were counted when made.",
];

export function buildReport(w: Workspace, type: ReportType, period: ResolvedPeriod, generatedAt: string): ReportDocument {
  const comparison = comparisonPeriod(period);
  const meta = REPORT_TYPES.find((r) => r.id === type)!;
  const base = {
    type,
    description: meta.description,
    period: { start: period.start, end: period.end, label: period.label },
    comparison,
    generatedAt,
    currency: w.settings.currency,
  };
  const t = periodTotals(w.transactions, period);
  const p = periodTotals(w.transactions, comparison);
  // Figures "as of" never run past today.
  const asOf = minDate(period.end, w.settings.today);

  switch (type) {
    case "statement": {
      const title =
        period.preset === "this-month" || period.preset === "previous-month"
          ? `Monthly statement · ${period.label}`
          : period.preset === "financial-year"
            ? `Financial-year statement · ${period.label}`
            : period.preset === "this-year"
              ? `Annual statement · ${period.label}`
              : `Statement · ${period.label}`;
      const cf = cashFlowTable(w, period);
      const nw = netWorth({
        baseCurrency: w.settings.currency,
        accounts: w.accounts,
        entries: w.transactions,
        holdings: w.holdings,
        liabilities: w.liabilities,
        asOf,
      });
      const sections: ReportSection[] = [];
      if (monthsIn(period) > 1) {
        sections.push({
          id: "monthly",
          title: "Month by month",
          chart: {
            kind: "bars",
            x: "month",
            series: [
              { key: "income", label: "Income" },
              { key: "expenses", label: "Expenses" },
            ],
          },
          table: {
            columns: [
              text("month", "Month"),
              money("income", "Income"),
              money("expenses", "Expenses"),
              money("net", "Net savings"),
              pct("rate", "Savings rate"),
            ],
            rows: monthlyTable(w, period),
          },
        });
      }
      sections.push(
        {
          id: "categories",
          title: "Spending by category",
          table: categoryTable(w, period, comparison),
          empty: "No spending in this period.",
        },
        { id: "income", title: "Income by source", table: incomeBySource(w, period), empty: "No income recorded in this period." },
        { id: "cash-flow", title: "Cash flow", description: "Bank, cash and wallet accounts.", table: cf.table },
      );
      return {
        ...base,
        title,
        metrics: [
          metric("Income", t.incomeMinor, p.incomeMinor),
          metric("Expenses", t.expensesMinor, p.expensesMinor, false),
          metric("Net savings", t.netSavingsMinor, p.netSavingsMinor),
          {
            label: "Savings rate",
            unit: "percent",
            value: bp(t.savingsRate),
            previous: bp(p.savingsRate),
            pointChange: t.savingsRate.available && p.savingsRate.available ? t.savingsRate.basisPoints - p.savingsRate.basisPoints : null,
            upIsGood: true,
          },
          { label: `Net worth at ${formatDate(asOf)}`, unit: "money", value: nw.netWorthMinor },
          { label: "Closing cash", unit: "money", value: cf.closing },
        ],
        sections,
        notes: [
          ...COMMON_NOTES,
          "Savings rate = net savings ÷ income × 100. Net savings = income − expenses.",
          "Net worth = assets − liabilities. Investments and debts use their latest entered values.",
          ...nw.notes,
        ],
      };
    }

    case "income": {
      const evr = expectedVsReceived(w.incomeSources, w.incomeRecords, w.transactions, period, w.settings.today);
      const salary = w.incomeSources.find((s) => s.incomeType === "salary");
      const history = salary ? payHistory(w.transactions, salary.id) : null;
      const sections: ReportSection[] = [
        { id: "sources", title: "Income by source", table: incomeBySource(w, period), empty: "No income recorded in this period." },
      ];
      if (monthsIn(period) > 1) {
        sections.push({
          id: "monthly",
          title: "Income each month",
          chart: { kind: "bars", x: "month", series: [{ key: "income", label: "Income" }] },
          table: {
            columns: [text("month", "Month"), money("income", "Income")],
            rows: monthlyTable(w, period).map((r) => ({ month: r.month, income: r.income })),
          },
        });
      }
      if (history && history.changes.length) {
        sections.push({
          id: "pay-changes",
          title: `${salary!.name}: pay changes`,
          table: {
            columns: [date("date", "From"), money("from", "Before"), money("to", "After"), pct("change", "Change")],
            rows: history.changes.map((c) => ({ date: c.date, from: c.fromMinor, to: c.toMinor, change: bp(c.change) })),
          },
        });
      }
      return {
        ...base,
        title: `Income report · ${period.label}`,
        metrics: [
          metric("Income received", t.incomeMinor, p.incomeMinor),
          { label: "Expected from schedules", unit: "money", value: evr.expectedMinor },
          { label: "Still outstanding", unit: "money", value: evr.outstandingMinor, upIsGood: false },
          { label: "Scheduled pay received", unit: "percent", value: bp(evr.coverage) },
        ],
        sections,
        notes: [
          "Expected pay comes from each source's schedule and is never counted as income until you record it as received.",
          "Irregular income has no schedule, so it appears in what was received but not in what was expected.",
        ],
      };
    }

    case "expense": {
      const spending = w.transactions.filter((x) => !x.deleted && x.status === "posted" && x.type === "expense" && inRange(x.date, period));
      const byTitle = new Map<string, number[]>();
      const byMethod = new Map<string, number[]>();
      for (const x of spending) {
        const k = x.title.trim() || "Untitled";
        byTitle.set(k, [...(byTitle.get(k) ?? []), x.amountMinor]);
        const m = x.paymentMethod ?? "not recorded";
        byMethod.set(m, [...(byMethod.get(m) ?? []), x.amountMinor]);
      }
      const days = rangeLengthInDays({ start: period.start, end: asOf < period.start ? period.start : asOf });
      const topPayees = [...byTitle.entries()]
        .map(([title, a]) => ({ payee: title, spent: sumMinor(a), count: a.length }))
        .sort((a, b) => b.spent - a.spent)
        .slice(0, 10);
      const methods = [...byMethod.entries()]
        .map(([m, a]) => ({ method: m.replace(/_/g, " "), spent: sumMinor(a), count: a.length }))
        .sort((a, b) => b.spent - a.spent);
      return {
        ...base,
        title: `Expense report · ${period.label}`,
        metrics: [
          metric("Spending", t.expensesMinor, p.expensesMinor, false),
          { label: "Before refunds", unit: "money", value: t.grossExpensesMinor },
          { label: "Refunds", unit: "money", value: t.refundsMinor },
          { label: "Average per day", unit: "money", value: days > 0 ? Math.round(t.expensesMinor / days) : null },
        ],
        sections: [
          { id: "categories", title: "By category", table: categoryTable(w, period, comparison), empty: "No spending in this period." },
          {
            id: "payees",
            title: "Largest payees",
            table: { columns: [text("payee", "Payee"), money("spent", "Spent"), count("count", "Payments")], rows: topPayees },
            empty: "No spending in this period.",
          },
          {
            id: "methods",
            title: "By payment method",
            table: { columns: [text("method", "Method"), money("spent", "Spent"), count("count", "Payments")], rows: methods },
            empty: "No spending in this period.",
          },
        ],
        notes: [...COMMON_NOTES, "Average per day divides spending by the days elapsed in the period."],
      };
    }

    case "savings": {
      const rows = monthlyTable(w, period);
      let running = 0;
      const withRunning = rows.map((r) => {
        running += r.net;
        return { ...r, cumulative: running };
      });
      const contributions = w.contributions.filter((c) => inRange(c.date, period));
      const goalNames = new Map(w.goals.map((g) => [g.id, g.name]));
      return {
        ...base,
        title: `Savings report · ${period.label}`,
        metrics: [
          metric("Net savings", t.netSavingsMinor, p.netSavingsMinor),
          {
            label: "Savings rate",
            unit: "percent",
            value: bp(t.savingsRate),
            previous: bp(p.savingsRate),
            pointChange: t.savingsRate.available && p.savingsRate.available ? t.savingsRate.basisPoints - p.savingsRate.basisPoints : null,
            upIsGood: true,
          },
          { label: "Put into goals", unit: "money", value: sumMinor(contributions.map((c) => c.amountMinor)) },
        ],
        sections: [
          {
            id: "monthly",
            title: "Savings each month",
            chart: { kind: "line", x: "month", series: [{ key: "cumulative", label: "Cumulative savings" }] },
            table: {
              columns: [
                text("month", "Month"),
                money("income", "Income"),
                money("expenses", "Expenses"),
                money("net", "Net savings"),
                pct("rate", "Rate"),
                money("cumulative", "Running total"),
              ],
              rows: withRunning,
            },
          },
          {
            id: "goals",
            title: "Goal contributions",
            table: {
              columns: [date("date", "Date"), text("goal", "Goal"), money("amount", "Amount")],
              rows: contributions
                .sort((a, b) => (a.date < b.date ? -1 : 1))
                .map((c) => ({ date: c.date, goal: goalNames.get(c.goalId) ?? "Goal", amount: c.amountMinor })),
            },
            empty: "No contributions in this period.",
          },
        ],
        notes: [
          "Net savings = income − expenses. Moving money into a goal doesn't change your savings or net worth: it earmarks money you already hold.",
        ],
      };
    }

    case "budget": {
      const rows: Array<Record<string, CellValue>> = [];
      const names = new Map(w.categories.map((c) => [c.id, c.name]));
      for (const b of w.budgets) {
        // Each budget window that ends inside the period (or the current one).
        let cursor: IsoDate = period.start;
        for (let i = 0; i < 60 && cursor <= period.end; i += 1) {
          const win = budgetWindow(b, cursor);
          if (!win) break;
          const today = w.settings.today;
          const ref = win.end < today ? win.end : today >= win.start ? today : win.start;
          const status = budgetStatus(b, w.transactions, w.categories, ref);
          rows.push({
            budget: b.name,
            category: b.categoryId ? (names.get(b.categoryId) ?? "Category") : "All spending",
            window: `${formatDate(win.start)} – ${formatDate(win.end)}`,
            available: status.availableMinor,
            spent: status.spentMinor,
            remaining: status.remainingMinor,
            used: bp(status.utilisation),
          });
          cursor = addDays(win.end, 1);
          if (win.start > w.settings.today) break;
        }
      }
      return {
        ...base,
        title: `Budget report · ${period.label}`,
        metrics: [
          { label: "Budgets", unit: "count", value: w.budgets.length },
          {
            label: "Periods over budget",
            unit: "count",
            value: rows.filter((r) => typeof r.remaining === "number" && r.remaining < 0).length,
          },
        ],
        sections: [
          {
            id: "budgets",
            title: "Budget periods",
            table: {
              columns: [
                text("budget", "Budget"),
                text("category", "Category"),
                text("window", "Period"),
                money("available", "Available"),
                money("spent", "Spent"),
                money("remaining", "Left"),
                pct("used", "Used"),
              ],
              rows,
            },
            empty: "No budgets cover this period.",
          },
        ],
        notes: [
          "Utilisation = eligible spending ÷ available budget × 100. Eligible spending is posted expenses minus refunds in the budget's category and its sub-categories.",
          "With rollover on, the unspent part of the previous period is added. Overspending is never carried forward.",
        ],
      };
    }

    case "cash-flow": {
      const cf = cashFlowTable(w, period);
      const sections: ReportSection[] = [{ id: "statement", title: "Cash flow statement", table: cf.table }];
      if (monthsIn(period) > 1) {
        const months = monthlySeries(w.transactions, period.end, monthsIn(period));
        sections.push({
          id: "monthly",
          title: "Closing cash each month",
          chart: { kind: "line", x: "month", series: [{ key: "closing", label: "Closing cash" }] },
          table: {
            columns: [text("month", "Month"), money("opening", "Opening"), money("closing", "Closing"), money("change", "Change")],
            rows: months.map((m) => {
              const r = cashFlowStatement(w.accounts, w.transactions, m.range, w.settings.currency);
              return { month: m.label, opening: r.openingMinor, closing: r.closingMinor, change: r.closingMinor - r.openingMinor };
            }),
          },
        });
      }
      return {
        ...base,
        title: `Cash flow · ${period.label}`,
        metrics: [
          { label: "Opening cash", unit: "money", value: cf.opening },
          { label: "Closing cash", unit: "money", value: cf.closing },
          { label: "Change", unit: "money", value: cf.closing - cf.opening },
        ],
        sections,
        notes: [
          "Closing cash = opening cash + money in − money out, across active bank, cash and wallet accounts.",
          "Card purchases are not cash outflows until the card is paid; paying it is a transfer out of cash.",
          "Moves between two of your own cash accounts appear on both sides and cancel out.",
        ],
      };
    }

    case "net-worth": {
      const now = netWorth({
        baseCurrency: w.settings.currency,
        accounts: w.accounts,
        entries: w.transactions,
        holdings: w.holdings,
        liabilities: w.liabilities,
        asOf,
      });
      const before = netWorth({
        baseCurrency: w.settings.currency,
        accounts: w.accounts,
        entries: w.transactions,
        holdings: w.holdings,
        liabilities: w.liabilities,
        asOf: comparison.end,
      });
      const line = (l: { label: string; kind: string; amountMinor: number; note?: string }) => ({
        item: l.label,
        kind: l.kind === "holding" ? "Investment" : l.kind === "liability" ? "Debt" : "Account",
        amount: l.amountMinor,
        note: l.note ?? "",
      });
      return {
        ...base,
        title: `Net worth · ${formatDate(asOf)}`,
        metrics: [
          metric("Net worth", now.netWorthMinor, before.netWorthMinor),
          metric("Assets", now.assetsMinor, before.assetsMinor),
          metric("Liabilities", now.liabilitiesMinor, before.liabilitiesMinor, false),
        ],
        sections: [
          {
            id: "assets",
            title: "Assets",
            table: {
              columns: [text("item", "Item"), text("kind", "Type"), money("amount", "Value"), text("note", "Note")],
              rows: now.assets.map(line),
              total: { item: "Total assets", amount: now.assetsMinor },
            },
            empty: "No assets recorded.",
          },
          {
            id: "liabilities",
            title: "Liabilities",
            table: {
              columns: [text("item", "Item"), text("kind", "Type"), money("amount", "Owed"), text("note", "Note")],
              rows: now.liabilities.map(line),
              total: { item: "Total liabilities", amount: now.liabilitiesMinor },
            },
            empty: "No liabilities recorded.",
          },
        ],
        notes: [
          "Net worth = total assets − total liabilities, at the end of the day shown.",
          "Account balances are rebuilt from the ledger for that day. Investments and debts use their latest entered values, so the comparison mostly reflects account changes.",
          "Savings goals are earmarks on money you already hold and never add to net worth.",
          ...now.notes,
        ],
      };
    }

    case "investment": {
      const pf = portfolio(w.holdings, w.settings.today);
      return {
        ...base,
        title: `Investments · ${formatDate(w.settings.today)}`,
        metrics: [
          { label: "Invested", unit: "money", value: pf.investedMinor },
          { label: "Current value", unit: "money", value: pf.valueMinor },
          { label: "Gain", unit: "money", value: pf.gainMinor },
          { label: "Simple return", unit: "percent", value: bp(pf.simpleReturn) },
        ],
        sections: [
          {
            id: "holdings",
            title: "Holdings",
            table: {
              columns: [
                text("name", "Holding"),
                text("type", "Type"),
                money("invested", "Invested"),
                money("value", "Value"),
                money("gain", "Gain"),
                pct("return", "Simple return"),
                date("valued", "Valued on"),
              ],
              rows: pf.holdings.map((h) => ({
                name: h.name,
                type: h.assetType.replace(/_/g, " "),
                invested: h.investedMinor,
                value: h.valueMinor,
                gain: h.gainMinor,
                return: bp(h.simpleReturn),
                valued: h.valuationDate,
              })),
              total: { name: "Total", invested: pf.investedMinor, value: pf.valueMinor, gain: pf.gainMinor, return: bp(pf.simpleReturn) },
            },
            empty: "No investments recorded.",
          },
          {
            id: "allocation",
            title: "Allocation",
            table: {
              columns: [text("type", "Asset type"), money("value", "Value"), pct("share", "Share"), count("count", "Holdings")],
              rows: pf.allocation.map((a) => ({
                type: a.assetType.replace(/_/g, " "),
                value: a.valueMinor,
                share: bp(a.share),
                count: a.count,
              })),
            },
            empty: "No investments recorded.",
          },
        ],
        notes: [
          "Values are the ones you entered, with their dates. FinSight never fetches or invents market prices.",
          "Simple return = (current value − invested) ÷ invested × 100. It is not annualised and ignores when money went in.",
          "Holdings without a current value count at cost and are left out of the return.",
        ],
      };
    }

    case "debt": {
      const cardBalances = new Map(
        w.accounts.filter((a) => a.nature === "liability").map((a) => [a.id, accountBalance(a, w.transactions).balanceMinor]),
      );
      const ds = debtSummary(w.liabilities, w.liabilityPayments, cardBalances, w.settings.today);
      const payments = w.liabilityPayments.filter((x) => inRange(x.date, period));
      const names = new Map(w.liabilities.map((l) => [l.id, l.name]));
      return {
        ...base,
        title: `Debts · ${period.label}`,
        metrics: [
          { label: "Outstanding", unit: "money", value: ds.outstandingMinor, upIsGood: false },
          { label: "Monthly obligation", unit: "money", value: ds.monthlyObligationMinor, upIsGood: false },
          { label: "Principal repaid in period", unit: "money", value: sumMinor(payments.map((x) => x.principalMinor)) },
          {
            label: "Interest and fees in period",
            unit: "money",
            value: sumMinor(payments.map((x) => x.interestMinor + x.feesMinor)),
            upIsGood: false,
          },
        ],
        sections: [
          {
            id: "debts",
            title: "Debts",
            table: {
              columns: [
                text("name", "Debt"),
                money("outstanding", "Outstanding"),
                money("monthly", "Monthly"),
                pct("rate", "Rate"),
                pct("repaid", "Repaid"),
                date("due", "Next due"),
              ],
              rows: ds.rows.map((d) => ({
                name: d.name,
                outstanding: d.outstandingMinor,
                monthly: d.monthlyObligationMinor,
                rate: d.interestRateBp,
                repaid: bp(d.progress),
                due: d.nextDueDate,
              })),
              total: { name: "Total", outstanding: ds.outstandingMinor, monthly: ds.monthlyObligationMinor },
            },
            empty: "No debts recorded.",
          },
          {
            id: "payments",
            title: "Repayments in the period",
            table: {
              columns: [
                date("date", "Date"),
                text("debt", "Debt"),
                money("principal", "Principal"),
                money("charges", "Interest and fees"),
                money("total", "Paid"),
              ],
              rows: payments.map((x) => ({
                date: x.date,
                debt: names.get(x.liabilityId) ?? "Debt",
                principal: x.principalMinor,
                charges: x.interestMinor + x.feesMinor,
                total: x.amountMinor,
              })),
            },
            empty: "No repayments recorded in this period.",
          },
        ],
        notes: [
          "Principal repaid reduces the debt and is not spending. Interest and fees are expenses.",
          "A debt linked to a credit-card account uses the card's ledger balance and is counted once.",
          "No payoff date is estimated; an expected closure date is shown only when you entered one.",
        ],
      };
    }
  }
}

/** CSV rows for a whole report: a header block, then each section's table. */
export function reportToCsvRows(doc: ReportDocument, formatCell: (value: CellValue, unit: ColumnUnit) => string): string[][] {
  const out: string[][] = [
    [doc.title],
    ["Period", `${doc.period.start} to ${doc.period.end}`],
    ["Compared with", `${doc.comparison.start} to ${doc.comparison.end}`],
    ["Generated", doc.generatedAt],
    ["Currency", doc.currency],
    [],
    ["Metric", "Value", "Previous"],
    ...doc.metrics.map((m) => [
      m.label,
      formatCell(m.value, m.unit),
      m.previous === undefined ? "" : formatCell(m.previous ?? null, m.unit),
    ]),
  ];
  for (const s of doc.sections) {
    out.push(
      [],
      [s.title],
      s.table.columns.map((c) => c.label),
    );
    for (const r of s.table.rows) out.push(s.table.columns.map((c) => formatCell(r[c.key] ?? null, c.unit)));
    if (s.table.total) out.push(s.table.columns.map((c) => formatCell(s.table.total![c.key] ?? null, c.unit)));
  }
  out.push([], ["How these figures were calculated"], ...doc.notes.map((n) => [n]));
  return out;
}
