/**
 * Moving a schedule on after a payment is settled.
 *
 * When the user confirms (or skips) the payment due on `date`, the rule's next
 * due date becomes the first scheduled date after it. The database functions
 * receive this date from the app and refuse anything not after `date`.
 */
import { type IsoDate, addDays } from "@/lib/finance/dates";
import { type Schedule, nextOccurrences, payrollSchedule, recurrenceSchedule } from "@/lib/finance/schedules";
import type { IncomeSourceInput, RecurringRuleInput } from "./types";

export function followingDate(schedule: Schedule, date: IsoDate, notAfter?: IsoDate | null): IsoDate | null {
  const [next] = nextOccurrences(schedule, addDays(date, 1), 1, { notAfter: notAfter ?? null });
  return next ?? null;
}

/** Next due date after settling `date`; null when the rule has ended. */
export function nextRuleDate(rule: RecurringRuleInput, date: IsoDate): IsoDate | null {
  const schedule = recurrenceSchedule(rule.frequency, rule.nextDueDate, rule.config);
  return followingDate(schedule, date, rule.endDate);
}

/** Next expected pay date after settling `date`; null for irregular income. */
export function nextIncomeDate(source: IncomeSourceInput, date: IsoDate): IsoDate | null {
  if (source.frequency === "irregular") return null;
  const schedule = payrollSchedule(source.frequency, source.nextExpectedDate ?? date, source.config);
  return followingDate(schedule, date);
}
