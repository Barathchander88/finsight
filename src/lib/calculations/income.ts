/**
 * Income tracking (PRD §7).
 *
 * Expected pay comes from each source's schedule. It is never counted as
 * income: only posted income transactions are (PRD §27 rule 5). This module
 * lines the two up so the user can see what arrived, what is late and what is
 * still to come.
 *
 * Status of an expected payment:
 *   expected   — due today or later, nothing recorded yet
 *   awaiting   — due date has passed and nothing is recorded (shown as late)
 *   delayed    — the user marked it delayed
 *   partial    — some of it has been recorded as received
 *   (received and cancelled payments drop off the list)
 */
import { type DateRange, type IsoDate, addDays, daysBetween, inRange } from "@/lib/finance/dates";
import { sumMinor } from "@/lib/finance/money";
import { type Ratio, percentChange, ratio } from "@/lib/finance/ratio";
import { ScheduleError, occurrencesInRange, payrollSchedule } from "@/lib/finance/schedules";
import type { MonthPoint } from "./cash-flow";
import type { IncomeSourceInput, LedgerEntryInput } from "./types";

export interface IncomeRecordInput {
  sourceId: string;
  expectedDate: IsoDate;
  expectedMinor: number;
  status: "received" | "partially_received" | "delayed" | "cancelled";
  receivedMinor: number;
}

export type ExpectedStatus = "expected" | "awaiting" | "delayed" | "partial";

export interface ExpectedPayment {
  sourceId: string;
  sourceName: string;
  date: IsoDate;
  expectedMinor: number;
  receivedMinor: number;
  /** expected − received. */
  outstandingMinor: number;
  status: ExpectedStatus;
  /** Days late, when past due. */
  daysLate: number;
}

/** How far back to look for unrecorded pay when a source has no next date (twice-monthly). */
const LOOKBACK_DAYS = 16;

export function expectedPayments(
  sources: readonly IncomeSourceInput[],
  records: readonly IncomeRecordInput[],
  today: IsoDate,
  horizonDays = 45,
): ExpectedPayment[] {
  const byKey = new Map(records.map((r) => [`${r.sourceId}:${r.expectedDate}`, r]));
  const out: ExpectedPayment[] = [];
  for (const s of sources) {
    if (!s.isActive || s.frequency === "irregular") continue;
    let dates: IsoDate[];
    try {
      const schedule = payrollSchedule(s.frequency, s.nextExpectedDate, s.config);
      const start = s.nextExpectedDate ?? addDays(today, -LOOKBACK_DAYS);
      dates = occurrencesInRange(schedule, { start, end: addDays(today, horizonDays) }, { notBefore: s.nextExpectedDate });
    } catch (error) {
      if (error instanceof ScheduleError) continue;
      throw error;
    }
    for (const date of dates) {
      const rec = byKey.get(`${s.id}:${date}`);
      if (rec && (rec.status === "received" || rec.status === "cancelled")) continue;
      const received = rec?.receivedMinor ?? 0;
      const status: ExpectedStatus =
        rec?.status === "partially_received" ? "partial" : rec?.status === "delayed" ? "delayed" : date < today ? "awaiting" : "expected";
      out.push({
        sourceId: s.id,
        sourceName: s.name,
        date,
        expectedMinor: s.netAmountMinor,
        receivedMinor: received,
        outstandingMinor: Math.max(s.netAmountMinor - received, 0),
        status,
        daysLate: date < today ? daysBetween(date, today) : 0,
      });
    }
  }
  return out.sort((a, b) => (a.date === b.date ? a.sourceName.localeCompare(b.sourceName) : a.date < b.date ? -1 : 1));
}

export interface IncomeEntry extends LedgerEntryInput {
  incomeSourceId?: string | null;
}

export interface ExpectedVsReceived {
  range: DateRange;
  /** Scheduled pay dated in the range (recorded or not), at the expected amount. */
  expectedMinor: number;
  /** All posted income in the range, from any source. */
  receivedMinor: number;
  /** Posted income linked to a scheduled source. */
  receivedFromScheduledMinor: number;
  /** Scheduled pay in the range not yet recorded (expected/awaiting/delayed/partial outstanding). */
  outstandingMinor: number;
  coverage: Ratio;
}

export function expectedVsReceived(
  sources: readonly IncomeSourceInput[],
  records: readonly IncomeRecordInput[],
  entries: readonly IncomeEntry[],
  range: DateRange,
  today: IsoDate,
): ExpectedVsReceived {
  const scheduled = new Set(sources.filter((s) => s.frequency !== "irregular").map((s) => s.id));
  // Recorded (settled or partly settled) expectations in the range.
  const recorded = records.filter((r) => inRange(r.expectedDate, range) && r.status !== "cancelled");
  const recordedKeys = new Set(records.map((r) => `${r.sourceId}:${r.expectedDate}`));
  // Still-open expectations in the range from the schedule.
  const open = expectedPayments(sources, records, today, Math.max(daysBetween(today, range.end), 0)).filter(
    (p) => inRange(p.date, range) && !recordedKeys.has(`${p.sourceId}:${p.date}`),
  );

  const expectedMinor = sumMinor([...recorded.map((r) => r.expectedMinor), ...open.map((p) => p.expectedMinor)]);
  const income = entries.filter((e) => !e.deleted && e.status === "posted" && e.type === "income" && inRange(e.date, range));
  const receivedMinor = sumMinor(income.map((e) => e.amountMinor));
  const receivedFromScheduledMinor = sumMinor(
    income.filter((e) => e.incomeSourceId && scheduled.has(e.incomeSourceId)).map((e) => e.amountMinor),
  );
  const outstandingMinor = sumMinor([
    ...open.map((p) => p.outstandingMinor),
    ...recorded
      .filter((r) => r.status === "partially_received" || r.status === "delayed")
      .map((r) => Math.max(r.expectedMinor - r.receivedMinor, 0)),
  ]);
  return {
    range,
    expectedMinor,
    receivedMinor,
    receivedFromScheduledMinor,
    outstandingMinor,
    coverage: ratio(receivedFromScheduledMinor, expectedMinor),
  };
}

export interface IncomeAnalytics {
  /** Average over complete months that had any income, within the series. */
  averageMonthlyMinor: number | null;
  monthsWithIncome: number;
  monthsConsidered: number;
  /** Lowest and highest complete month. */
  lowestMinor: number | null;
  highestMinor: number | null;
  /** Latest complete month vs the first complete month in the series. */
  growth: Ratio | null;
  /** Coefficient of variation in basis points (lower = steadier). */
  variability: Ratio | null;
}

/** Analytics over complete months only: the current month is still in progress. */
export function incomeAnalytics(series: readonly MonthPoint[], today: IsoDate): IncomeAnalytics {
  const complete = series.filter((m) => m.range.end < today);
  const withIncome = complete.filter((m) => m.incomeMinor > 0);
  if (withIncome.length === 0) {
    return {
      averageMonthlyMinor: null,
      monthsWithIncome: 0,
      monthsConsidered: complete.length,
      lowestMinor: null,
      highestMinor: null,
      growth: null,
      variability: null,
    };
  }
  const values = withIncome.map((m) => m.incomeMinor);
  const total = sumMinor(values);
  const average = Math.round(total / values.length);
  // Standard deviation in minor units; floats are fine for a dispersion statistic that is shown rounded.
  const variance = values.reduce((acc, v) => acc + (v - average) ** 2, 0) / values.length;
  const sd = Math.round(Math.sqrt(variance));
  const first = withIncome[0]!;
  const last = withIncome.at(-1)!;
  return {
    averageMonthlyMinor: average,
    monthsWithIncome: withIncome.length,
    monthsConsidered: complete.length,
    lowestMinor: Math.min(...values),
    highestMinor: Math.max(...values),
    growth: withIncome.length >= 2 ? percentChange(last.incomeMinor, first.incomeMinor) : null,
    variability: ratio(sd, average),
  };
}

export interface PayChange {
  date: IsoDate;
  fromMinor: number;
  toMinor: number;
  change: Ratio;
}

/** Changes in the amount received from one source, oldest first (salary history). */
export function payHistory(
  entries: readonly IncomeEntry[],
  sourceId: string,
): { payments: Array<{ date: IsoDate; amountMinor: number }>; changes: PayChange[] } {
  const payments = entries
    .filter((e) => !e.deleted && e.status === "posted" && e.type === "income" && e.incomeSourceId === sourceId)
    .map((e) => ({ date: e.date, amountMinor: e.amountMinor }))
    .sort((a, b) => (a.date < b.date ? -1 : a.date > b.date ? 1 : 0));
  // Merge partial payments against the same month into one figure per month.
  const byMonth = new Map<string, { date: IsoDate; amountMinor: number }>();
  for (const p of payments) {
    const key = p.date.slice(0, 7);
    const prev = byMonth.get(key);
    byMonth.set(key, prev ? { date: prev.date, amountMinor: prev.amountMinor + p.amountMinor } : { ...p });
  }
  const monthly = [...byMonth.values()];
  const changes: PayChange[] = [];
  for (let i = 1; i < monthly.length; i += 1) {
    const prev = monthly[i - 1]!;
    const cur = monthly[i]!;
    if (cur.amountMinor !== prev.amountMinor) {
      changes.push({
        date: cur.date,
        fromMinor: prev.amountMinor,
        toMinor: cur.amountMinor,
        change: percentChange(cur.amountMinor, prev.amountMinor),
      });
    }
  }
  return { payments: monthly, changes };
}
