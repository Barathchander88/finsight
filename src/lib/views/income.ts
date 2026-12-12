/**
 * The Income module's figures, computed from a workspace. Expected pay comes
 * from each source's schedule and is never counted as income: only posted
 * income transactions are (PRD §27 rule 5).
 */
import {
  type ExpectedPayment,
  type ExpectedVsReceived,
  type IncomeAnalytics,
  type IncomeRecordInput,
  type PayChange,
  expectedPayments,
  expectedVsReceived,
  incomeAnalytics,
  payHistory,
} from "@/lib/calculations/income";
import { type MonthPoint, monthlySeries } from "@/lib/calculations/cash-flow";
import type { IncomeRecord, IncomeSource, Transaction } from "@/lib/data/rows";
import { type DateRange, type IsoDate, endOfMonth, inRange, startOfMonth } from "@/lib/finance/dates";
import { sumMinor } from "@/lib/finance/money";
import { describeSchedule, payrollSchedule, ScheduleError } from "@/lib/finance/schedules";
import type { Workspace } from "@/lib/workspace/types";

export interface IncomeSourceRow {
  source: IncomeSource;
  schedule: string;
  /** Next open expected payment, if any. */
  next: ExpectedPayment | null;
  lastReceived: { date: IsoDate; amountMinor: number } | null;
  receivedThisMonthMinor: number;
  /** Months of pay (partials merged), oldest first. */
  payments: Array<{ date: IsoDate; amountMinor: number }>;
  changes: PayChange[];
}

export interface IncomeView {
  today: IsoDate;
  month: DateRange;
  thisMonth: ExpectedVsReceived;
  /** Posted income this month that isn't linked to a scheduled source (freelance, gifts…). */
  otherIncomeThisMonthMinor: number;
  expected: ExpectedPayment[];
  /** Late (awaiting), delayed or partly paid. */
  needsAttention: number;
  /** Up to `months` months ending this month, from the first month with income (at least six). */
  series: MonthPoint[];
  analytics: IncomeAnalytics;
  sources: IncomeSourceRow[];
  /** Posted income entries, newest first. */
  recent: Transaction[];
}

export function recordInputs(records: readonly IncomeRecord[]): IncomeRecordInput[] {
  return records.map((r) => ({
    sourceId: r.sourceId,
    expectedDate: r.expectedDate,
    expectedMinor: r.expectedMinor,
    status: r.status,
    receivedMinor: r.receivedMinor,
  }));
}

export function scheduleText(source: IncomeSource): string {
  try {
    return describeSchedule(payrollSchedule(source.frequency, source.nextExpectedDate, source.config));
  } catch (error) {
    if (error instanceof ScheduleError) return "Schedule needs attention";
    throw error;
  }
}

export function incomeView(w: Workspace, months = 12): IncomeView {
  const today = w.settings.today;
  const month = { start: startOfMonth(today), end: endOfMonth(today) };
  const records = recordInputs(w.incomeRecords);
  const posted = w.transactions.filter((t) => !t.deleted && t.status === "posted" && t.type === "income");
  const thisMonth = expectedVsReceived(w.incomeSources, records, w.transactions, month, today);
  const expected = expectedPayments(w.incomeSources, records, today, 45);
  const full = monthlySeries(w.transactions, today, months);
  // Drop leading months before any income was recorded, keeping at least six.
  const first = full.findIndex((m) => m.incomeMinor > 0);
  const series = first > 0 ? full.slice(Math.min(first, Math.max(full.length - 6, 0))) : full;

  const sources = w.incomeSources
    .map((source): IncomeSourceRow => {
      const own = posted.filter((t) => t.incomeSourceId === source.id);
      const history = payHistory(own, source.id);
      let last: Transaction | null = null;
      for (const t of own) if (!last || t.date > last.date) last = t;
      return {
        source,
        schedule: scheduleText(source),
        next: expected.find((p) => p.sourceId === source.id) ?? null,
        lastReceived: last ? { date: last.date, amountMinor: last.amountMinor } : null,
        receivedThisMonthMinor: sumMinor(own.filter((t) => inRange(t.date, month)).map((t) => t.amountMinor)),
        payments: history.payments,
        changes: history.changes,
      };
    })
    .sort((a, b) => Number(b.source.isActive) - Number(a.source.isActive) || a.source.name.localeCompare(b.source.name));

  return {
    today,
    month,
    thisMonth,
    otherIncomeThisMonthMinor: thisMonth.receivedMinor - thisMonth.receivedFromScheduledMinor,
    expected,
    needsAttention: expected.filter((p) => p.status !== "expected").length,
    series,
    analytics: incomeAnalytics(series, today),
    sources,
    recent: [...posted]
      .sort((a, b) => (a.date === b.date ? b.createdAt.localeCompare(a.createdAt) : b.date.localeCompare(a.date)))
      .slice(0, 12),
  };
}
