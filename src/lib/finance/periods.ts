/**
 * Reporting periods.
 *
 * Every period is an inclusive range of calendar dates. Month-based presets use
 * whole calendar months; the financial year follows the user's configured start
 * month (India: April → March).
 *
 * See docs/CALCULATIONS.md §4.
 */
import {
  type DateRange,
  type IsoDate,
  addDays,
  dateParts,
  daysBetween,
  endOfMonth,
  formatDate,
  fromMonthIndex,
  fromParts,
  isIsoDate,
  monthIndex,
  monthName,
  rangeLengthInDays,
} from "./dates";

export const PERIOD_PRESETS = [
  "this-month",
  "previous-month",
  "last-3-months",
  "last-6-months",
  "this-year",
  "financial-year",
  "custom",
] as const;

export type PeriodPreset = (typeof PERIOD_PRESETS)[number];

export const PERIOD_LABELS: Record<PeriodPreset, string> = {
  "this-month": "This month",
  "previous-month": "Previous month",
  "last-3-months": "Last 3 months",
  "last-6-months": "Last 6 months",
  "this-year": "This year",
  "financial-year": "Financial year",
  custom: "Custom range",
};

export const DEFAULT_PERIOD: PeriodPreset = "this-month";
export const DEFAULT_FISCAL_YEAR_START_MONTH = 4;
/** Custom ranges longer than this are rejected to keep reports bounded. */
export const MAX_CUSTOM_RANGE_DAYS = 366 * 5;

export function isPeriodPreset(value: unknown): value is PeriodPreset {
  return typeof value === "string" && (PERIOD_PRESETS as readonly string[]).includes(value);
}

export interface ResolvedPeriod extends DateRange {
  preset: PeriodPreset;
  /** Short human label for the range, e.g. "December 2026" or "FY 2026–27". */
  label: string;
  /** Number of whole calendar months, when the period is month-aligned. */
  months: number | null;
}

interface ResolveOptions {
  fiscalYearStartMonth?: number;
  custom?: Partial<DateRange> | null;
}

function monthSpan(endIndex: number, months: number): DateRange {
  const start = fromMonthIndex(endIndex - (months - 1), 1);
  const end = endOfMonth(fromMonthIndex(endIndex, 1));
  return { start, end };
}

function monthLabel(range: DateRange): string {
  const s = dateParts(range.start);
  const e = dateParts(range.end);
  if (s.year === e.year && s.month === e.month) return `${monthName(s.month)} ${s.year}`;
  if (s.year === e.year) return `${monthName(s.month, "short")} – ${monthName(e.month, "short")} ${e.year}`;
  return `${monthName(s.month, "short")} ${s.year} – ${monthName(e.month, "short")} ${e.year}`;
}

export function fiscalYearRange(today: IsoDate, startMonth = DEFAULT_FISCAL_YEAR_START_MONTH): DateRange {
  const { year, month } = dateParts(today);
  const startYear = month >= startMonth ? year : year - 1;
  const start = fromParts(startYear, startMonth, 1);
  const end = addDays(fromParts(startYear + 1, startMonth, 1), -1);
  return { start, end };
}

export function fiscalYearLabel(range: DateRange): string {
  const s = dateParts(range.start).year;
  const e = dateParts(range.end).year;
  return s === e ? `FY ${s}` : `FY ${s}–${String(e).slice(-2)}`;
}

/**
 * Resolve a preset into concrete dates. An invalid custom range falls back to
 * this month rather than throwing, because it usually comes from a URL.
 */
export function resolvePeriod(preset: PeriodPreset, today: IsoDate, options: ResolveOptions = {}): ResolvedPeriod {
  const fyStart = options.fiscalYearStartMonth ?? DEFAULT_FISCAL_YEAR_START_MONTH;
  const current = monthIndex(today);

  switch (preset) {
    case "this-month": {
      const range = monthSpan(current, 1);
      return { preset, ...range, label: monthLabel(range), months: 1 };
    }
    case "previous-month": {
      const range = monthSpan(current - 1, 1);
      return { preset, ...range, label: monthLabel(range), months: 1 };
    }
    case "last-3-months": {
      const range = monthSpan(current, 3);
      return { preset, ...range, label: monthLabel(range), months: 3 };
    }
    case "last-6-months": {
      const range = monthSpan(current, 6);
      return { preset, ...range, label: monthLabel(range), months: 6 };
    }
    case "this-year": {
      const { year } = dateParts(today);
      return {
        preset,
        start: fromParts(year, 1, 1),
        end: fromParts(year, 12, 31),
        label: String(year),
        months: 12,
      };
    }
    case "financial-year": {
      const range = fiscalYearRange(today, fyStart);
      return { preset, ...range, label: fiscalYearLabel(range), months: 12 };
    }
    case "custom": {
      const validated = validateCustomRange(options.custom);
      if (!validated.ok) return resolvePeriod("this-month", today, options);
      const range = validated.range;
      return {
        preset,
        ...range,
        label: `${formatDate(range.start)} – ${formatDate(range.end)}`,
        months: null,
      };
    }
  }
}

export type CustomRangeResult = { ok: true; range: DateRange } | { ok: false; error: string };

export function validateCustomRange(input: Partial<DateRange> | null | undefined): CustomRangeResult {
  if (!input?.start || !input.end) return { ok: false, error: "Choose a start and end date" };
  if (!isIsoDate(input.start) || !isIsoDate(input.end)) return { ok: false, error: "Use real calendar dates" };
  if (input.start > input.end) return { ok: false, error: "The start date must be on or before the end date" };
  if (rangeLengthInDays({ start: input.start, end: input.end }) > MAX_CUSTOM_RANGE_DAYS) {
    return { ok: false, error: "Choose a range of five years or less" };
  }
  return { ok: true, range: { start: input.start, end: input.end } };
}

/**
 * The period a value is compared against: the same number of months
 * immediately before for month-aligned periods, otherwise the same number of
 * days immediately before.
 */
export function comparisonPeriod(period: ResolvedPeriod): DateRange & { label: string } {
  if (period.months !== null && period.preset !== "custom") {
    const endIndex = monthIndex(period.start) - 1;
    const range = monthSpan(endIndex, period.months);
    const label =
      period.preset === "financial-year"
        ? fiscalYearLabel(range)
        : period.preset === "this-year"
          ? String(dateParts(range.start).year)
          : monthLabel(range);
    return { ...range, label };
  }
  const length = daysBetween(period.start, period.end) + 1;
  const end = addDays(period.start, -1);
  const start = addDays(end, -(length - 1));
  return { start, end, label: `${formatDate(start)} – ${formatDate(end)}` };
}

/** Serialise a period selection into URL search params. */
export function periodToSearchParams(preset: PeriodPreset, custom?: DateRange): URLSearchParams {
  const params = new URLSearchParams({ period: preset });
  if (preset === "custom" && custom) {
    params.set("from", custom.start);
    params.set("to", custom.end);
  }
  return params;
}

/** Read a period selection back from URL search params, falling back to the user's default. */
export function periodFromSearchParams(
  params: Record<string, string | string[] | undefined>,
  fallback: PeriodPreset = DEFAULT_PERIOD,
): { preset: PeriodPreset; custom: Partial<DateRange> | null } {
  const raw = Array.isArray(params.period) ? params.period[0] : params.period;
  const preset = isPeriodPreset(raw) ? raw : fallback;
  if (preset !== "custom") return { preset, custom: null };
  const from = Array.isArray(params.from) ? params.from[0] : params.from;
  const to = Array.isArray(params.to) ? params.to[0] : params.to;
  return {
    preset,
    custom: { start: isIsoDate(from) ? from : undefined, end: isIsoDate(to) ? to : undefined },
  };
}
