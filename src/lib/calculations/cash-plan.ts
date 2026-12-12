/**
 * Upcoming money calendar (forecast, not fact).
 *
 * Projects expected pay dates and scheduled commitments over a window. These
 * are expectations: nothing here is counted as received or paid until a
 * transaction is posted (PRD §27 rules 5 and 6).
 */
import { type DateRange, type IsoDate, maxDate } from "@/lib/finance/dates";
import { multiplyMinor, sumMinor } from "@/lib/finance/money";
import { ScheduleError, occurrencesInRange, payrollSchedule, recurrenceSchedule } from "@/lib/finance/schedules";
import type { IncomeSourceInput, RecurringRuleInput } from "./types";

export interface ScheduledEvent {
  id: string;
  sourceId: string;
  kind: "income" | "commitment";
  label: string;
  date: IsoDate;
  amountMinor: number;
}

export interface CashPlan {
  window: DateRange;
  events: ScheduledEvent[];
  expectedIncomeMinor: number;
  scheduledOutflowMinor: number;
  /** expected income − scheduled outflows over the window. */
  uncommittedMinor: number;
  /** Income sources with no fixed schedule; not projected. */
  irregularSources: string[];
  /** Sources or rules whose configuration could not be projected. */
  skipped: string[];
}

/**
 * Projects events within `window`. Income is projected from its next expected
 * date onward, commitments from their next due date onward, so a date the user
 * has already moved past is never assumed to be pending.
 */
export function cashPlan(window: DateRange, incomeSources: readonly IncomeSourceInput[], rules: readonly RecurringRuleInput[]): CashPlan {
  const events: ScheduledEvent[] = [];
  const irregularSources: string[] = [];
  const skipped: string[] = [];

  for (const source of incomeSources) {
    if (!source.isActive) continue;
    if (source.frequency === "irregular") {
      irregularSources.push(source.name);
      continue;
    }
    try {
      const schedule = payrollSchedule(source.frequency, source.nextExpectedDate, source.config);
      const notBefore = source.nextExpectedDate ? maxDate(source.nextExpectedDate, window.start) : window.start;
      for (const date of occurrencesInRange(schedule, window, { notBefore })) {
        events.push({
          id: `${source.id}:${date}`,
          sourceId: source.id,
          kind: "income",
          label: source.name,
          date,
          amountMinor: source.netAmountMinor,
        });
      }
    } catch (error) {
      if (error instanceof ScheduleError) skipped.push(source.name);
      else throw error;
    }
  }

  for (const rule of rules) {
    if (!rule.isActive) continue;
    try {
      const schedule = recurrenceSchedule(rule.frequency, rule.nextDueDate, rule.config);
      const dates = occurrencesInRange(schedule, window, {
        notBefore: maxDate(rule.nextDueDate, window.start),
        notAfter: rule.endDate,
      });
      for (const date of dates) {
        events.push({
          id: `${rule.id}:${date}`,
          sourceId: rule.id,
          kind: rule.direction === "inflow" ? "income" : "commitment",
          label: rule.title,
          date,
          amountMinor: rule.amountMinor,
        });
      }
    } catch (error) {
      if (error instanceof ScheduleError) skipped.push(rule.title);
      else throw error;
    }
  }

  events.sort((a, b) =>
    a.date === b.date ? (a.kind === b.kind ? a.label.localeCompare(b.label) : a.kind === "income" ? -1 : 1) : a.date < b.date ? -1 : 1,
  );

  const expectedIncomeMinor = sumMinor(events.filter((e) => e.kind === "income").map((e) => e.amountMinor));
  const scheduledOutflowMinor = sumMinor(events.filter((e) => e.kind === "commitment").map((e) => e.amountMinor));

  return {
    window,
    events,
    expectedIncomeMinor,
    scheduledOutflowMinor,
    uncommittedMinor: expectedIncomeMinor - scheduledOutflowMinor,
    irregularSources,
    skipped,
  };
}

/** Expected income from one source inside a range: occurrences × net amount. */
export function expectedIncome(source: IncomeSourceInput, range: DateRange): { dates: IsoDate[]; totalMinor: number } {
  if (!source.isActive || source.frequency === "irregular") return { dates: [], totalMinor: 0 };
  const schedule = payrollSchedule(source.frequency, source.nextExpectedDate, source.config);
  const dates = occurrencesInRange(schedule, range);
  return { dates, totalMinor: multiplyMinor(source.netAmountMinor, dates.length) };
}
