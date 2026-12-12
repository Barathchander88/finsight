/**
 * Schedule engine for pay cycles and recurring commitments.
 *
 * A schedule is projected from its configuration, never assumed: a fortnightly
 * salary lands three times in some months, a "31st of the month" bill lands on
 * the 30th in April and the 28th in February, and an irregular income is not
 * projected at all.
 *
 * Projected dates are *expected* dates. Nothing here records money as received
 * or paid. See docs/CALCULATIONS.md §5.
 */
import { z } from "zod";
import { type DateRange, type IsoDate, addDays, clampedDay, dateParts, daysBetween, fromMonthIndex, isIsoDate, monthIndex } from "./dates";

export const PAYROLL_FREQUENCIES = ["monthly", "twice_monthly", "fortnightly", "weekly", "every_10_days", "custom", "irregular"] as const;
export type PayrollFrequency = (typeof PAYROLL_FREQUENCIES)[number];

export const PAYROLL_FREQUENCY_LABELS: Record<PayrollFrequency, string> = {
  monthly: "Monthly",
  twice_monthly: "Twice a month",
  fortnightly: "Every 14 days",
  weekly: "Weekly",
  every_10_days: "Every 10 days",
  custom: "Custom interval",
  irregular: "Irregular",
};

export const RECURRENCE_FREQUENCIES = ["monthly", "weekly", "daily", "quarterly", "annually", "custom"] as const;
export type RecurrenceFrequency = (typeof RECURRENCE_FREQUENCIES)[number];

export const RECURRENCE_FREQUENCY_LABELS: Record<RecurrenceFrequency, string> = {
  daily: "Daily",
  weekly: "Weekly",
  monthly: "Monthly",
  quarterly: "Quarterly",
  annually: "Yearly",
  custom: "Custom interval",
};

export const INTERVAL_UNITS = ["day", "week", "month"] as const;
export type IntervalUnit = (typeof INTERVAL_UNITS)[number];

export const intervalSchema = z.object({
  unit: z.enum(INTERVAL_UNITS),
  count: z.number().int().min(1).max(366),
});
export type Interval = z.infer<typeof intervalSchema>;

/** Shape of `income_sources.schedule_config` and `recurring_rules.interval_config`. */
export const scheduleConfigSchema = z
  .object({
    /** twice_monthly: the two pay days, 1–31 (31 = last day of the month). */
    payDays: z.tuple([z.number().int().min(1).max(31), z.number().int().min(1).max(31)]).optional(),
    /** monthly: pay/due day 1–31; defaults to the anchor date's day. */
    dayOfMonth: z.number().int().min(1).max(31).optional(),
    /** custom: the repeat interval. */
    interval: intervalSchema.optional(),
  })
  .strict();
export type ScheduleConfig = z.infer<typeof scheduleConfigSchema>;

export type Schedule =
  | { kind: "days"; every: number; anchor: IsoDate }
  | { kind: "months"; every: number; anchor: IsoDate; dayOfMonth: number }
  | { kind: "semi-monthly"; payDays: readonly [number, number] }
  | { kind: "irregular" };

export class ScheduleError extends Error {
  constructor(message: string) {
    super(message);
    this.name = "ScheduleError";
  }
}

function fromInterval(interval: Interval, anchor: IsoDate, dayOfMonth?: number): Schedule {
  switch (interval.unit) {
    case "day":
      return { kind: "days", every: interval.count, anchor };
    case "week":
      return { kind: "days", every: interval.count * 7, anchor };
    case "month":
      return { kind: "months", every: interval.count, anchor, dayOfMonth: dayOfMonth ?? dateParts(anchor).day };
  }
}

/** Build the schedule for an income source from its stored configuration. */
export function payrollSchedule(frequency: PayrollFrequency, nextExpectedDate: IsoDate | null, config: ScheduleConfig = {}): Schedule {
  if (frequency === "irregular") return { kind: "irregular" };
  if (frequency === "twice_monthly") {
    const payDays = config.payDays ?? [1, 15];
    return { kind: "semi-monthly", payDays: [Math.min(...payDays), Math.max(...payDays)] as const };
  }
  if (!nextExpectedDate || !isIsoDate(nextExpectedDate)) {
    throw new ScheduleError(`A ${PAYROLL_FREQUENCY_LABELS[frequency].toLowerCase()} schedule needs a next expected date`);
  }
  switch (frequency) {
    case "monthly":
      return {
        kind: "months",
        every: 1,
        anchor: nextExpectedDate,
        dayOfMonth: config.dayOfMonth ?? dateParts(nextExpectedDate).day,
      };
    case "fortnightly":
      return { kind: "days", every: 14, anchor: nextExpectedDate };
    case "weekly":
      return { kind: "days", every: 7, anchor: nextExpectedDate };
    case "every_10_days":
      return { kind: "days", every: 10, anchor: nextExpectedDate };
    case "custom":
      if (!config.interval) throw new ScheduleError("A custom schedule needs an interval");
      return fromInterval(config.interval, nextExpectedDate, config.dayOfMonth);
  }
}

/** Build the schedule for a recurring commitment from its stored configuration. */
export function recurrenceSchedule(frequency: RecurrenceFrequency, nextDueDate: IsoDate, config: ScheduleConfig = {}): Schedule {
  if (!isIsoDate(nextDueDate)) throw new ScheduleError("A recurring commitment needs a next due date");
  const day = config.dayOfMonth ?? dateParts(nextDueDate).day;
  switch (frequency) {
    case "daily":
      return { kind: "days", every: 1, anchor: nextDueDate };
    case "weekly":
      return { kind: "days", every: 7, anchor: nextDueDate };
    case "monthly":
      return { kind: "months", every: 1, anchor: nextDueDate, dayOfMonth: day };
    case "quarterly":
      return { kind: "months", every: 3, anchor: nextDueDate, dayOfMonth: day };
    case "annually":
      return { kind: "months", every: 12, anchor: nextDueDate, dayOfMonth: day };
    case "custom":
      if (!config.interval) throw new ScheduleError("A custom schedule needs an interval");
      return fromInterval(config.interval, nextDueDate, config.dayOfMonth);
  }
}

export interface ScheduleBounds {
  /** No occurrence before this date (e.g. a rule's start). */
  notBefore?: IsoDate | null;
  /** No occurrence after this date (e.g. a rule's end date). */
  notAfter?: IsoDate | null;
}

const MAX_OCCURRENCES = 4000;

/** Every scheduled date inside `range` (inclusive), ascending. */
export function occurrencesInRange(schedule: Schedule, range: DateRange, bounds: ScheduleBounds = {}): IsoDate[] {
  const start = bounds.notBefore && bounds.notBefore > range.start ? bounds.notBefore : range.start;
  const end = bounds.notAfter && bounds.notAfter < range.end ? bounds.notAfter : range.end;
  if (start > end) return [];

  const out: IsoDate[] = [];
  const push = (date: IsoDate) => {
    if (date >= start && date <= end) out.push(date);
    if (out.length > MAX_OCCURRENCES) throw new ScheduleError("Schedule produced too many occurrences");
  };

  switch (schedule.kind) {
    case "irregular":
      return [];

    case "days": {
      const offset = daysBetween(schedule.anchor, start);
      let k = Math.ceil(offset / schedule.every);
      for (;;) {
        const date = addDays(schedule.anchor, k * schedule.every);
        if (date > end) break;
        push(date);
        k += 1;
      }
      return out;
    }

    case "months": {
      const anchorIndex = monthIndex(schedule.anchor);
      let k = Math.floor((monthIndex(start) - anchorIndex) / schedule.every) - 1;
      for (;;) {
        const idx = anchorIndex + k * schedule.every;
        const date = fromMonthIndex(idx, schedule.dayOfMonth);
        if (date > end) break;
        push(date);
        k += 1;
      }
      return out;
    }

    case "semi-monthly": {
      const last = monthIndex(end);
      for (let idx = monthIndex(start); idx <= last; idx += 1) {
        const { year, month } = dateParts(fromMonthIndex(idx));
        const days = new Set(schedule.payDays.map((d) => clampedDay(year, month, d)));
        for (const date of [...days].sort()) push(date);
      }
      return out;
    }
  }
}

/** The next `count` scheduled dates on or after `from`. */
export function nextOccurrences(schedule: Schedule, from: IsoDate, count: number, bounds: ScheduleBounds = {}): IsoDate[] {
  if (schedule.kind === "irregular" || count <= 0) return [];
  const out: IsoDate[] = [];
  let windowStart = from;
  // Widen the window a year at a time; every supported schedule repeats within 366 days × 12.
  for (let i = 0; i < 12 && out.length < count; i += 1) {
    const windowEnd = addDays(windowStart, 365);
    const found = occurrencesInRange(schedule, { start: windowStart, end: windowEnd }, bounds);
    out.push(...found);
    windowStart = addDays(windowEnd, 1);
    if (bounds.notAfter && windowStart > bounds.notAfter) break;
  }
  return out.slice(0, count);
}

export function ordinal(n: number): string {
  const mod100 = n % 100;
  if (mod100 >= 11 && mod100 <= 13) return `${n}th`;
  switch (n % 10) {
    case 1:
      return `${n}st`;
    case 2:
      return `${n}nd`;
    case 3:
      return `${n}rd`;
    default:
      return `${n}th`;
  }
}

function dayPhrase(day: number): string {
  return day >= 29 ? `${ordinal(day)} (or the month's last day)` : ordinal(day);
}

/** Plain-language description, e.g. "On the 1st and 15th of every month". */
export function describeSchedule(schedule: Schedule): string {
  switch (schedule.kind) {
    case "irregular":
      return "No fixed schedule";
    case "days":
      if (schedule.every === 1) return "Every day";
      if (schedule.every === 7) return "Every week";
      if (schedule.every % 7 === 0) return `Every ${schedule.every / 7} weeks`;
      return `Every ${schedule.every} days`;
    case "months":
      if (schedule.every === 1) return `Monthly on the ${dayPhrase(schedule.dayOfMonth)}`;
      if (schedule.every === 3) return `Every quarter on the ${dayPhrase(schedule.dayOfMonth)}`;
      if (schedule.every === 12) return `Every year on the ${dayPhrase(schedule.dayOfMonth)}`;
      return `Every ${schedule.every} months on the ${dayPhrase(schedule.dayOfMonth)}`;
    case "semi-monthly": {
      const [a, b] = schedule.payDays;
      return a === b ? `Monthly on the ${dayPhrase(a)}` : `On the ${ordinal(a)} and ${dayPhrase(b)} of every month`;
    }
  }
}
