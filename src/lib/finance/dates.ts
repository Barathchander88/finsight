/**
 * Date-only values.
 *
 * Transaction dates, pay dates and due dates are calendar days, not instants.
 * They are stored and passed around as ISO strings ("2026-12-11") and all
 * arithmetic runs in UTC through date-fns + UTCDate, so a date never shifts
 * because the server, the browser or the user is in a different timezone.
 *
 * "Today" is the only place a timezone matters: it is resolved in the user's
 * configured zone (default Asia/Kolkata).
 *
 * See docs/CALCULATIONS.md §3.
 */
import { UTCDate } from "@date-fns/utc";
import { addDays as fnsAddDays, addMonths as fnsAddMonths, differenceInCalendarDays, getDaysInMonth } from "date-fns";

export type IsoDate = string & { readonly __brand: "IsoDate" };

export const DEFAULT_TIMEZONE = "Asia/Kolkata";

const ISO_DATE = /^(\d{4})-(\d{2})-(\d{2})$/;

export function isIsoDate(value: unknown): value is IsoDate {
  if (typeof value !== "string") return false;
  const match = ISO_DATE.exec(value);
  if (!match) return false;
  const year = Number(match[1]);
  const month = Number(match[2]);
  const day = Number(match[3]);
  if (year < 1900 || year > 2200 || month < 1 || month > 12 || day < 1) return false;
  return day <= daysInMonth(year, month);
}

export function toIsoDate(value: string): IsoDate {
  if (!isIsoDate(value)) throw new RangeError(`Not a valid calendar date: ${value}`);
  return value;
}

export interface DateParts {
  year: number;
  /** 1–12 */
  month: number;
  day: number;
}

export function dateParts(date: IsoDate): DateParts {
  return {
    year: Number(date.slice(0, 4)),
    month: Number(date.slice(5, 7)),
    day: Number(date.slice(8, 10)),
  };
}

export function fromParts(year: number, month: number, day: number): IsoDate {
  return toIsoDate(`${String(year).padStart(4, "0")}-${String(month).padStart(2, "0")}-${String(day).padStart(2, "0")}`);
}

function toUtc(date: IsoDate): UTCDate {
  const { year, month, day } = dateParts(date);
  return new UTCDate(year, month - 1, day);
}

function fromUtc(date: Date): IsoDate {
  return fromParts(date.getUTCFullYear(), date.getUTCMonth() + 1, date.getUTCDate());
}

export function daysInMonth(year: number, month: number): number {
  return getDaysInMonth(new UTCDate(year, month - 1, 1));
}

/** The calendar date it currently is in `timeZone`. */
export function todayIn(timeZone: string = DEFAULT_TIMEZONE, now: Date = new Date()): IsoDate {
  const parts = new Intl.DateTimeFormat("en-US", {
    timeZone,
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
  }).formatToParts(now);
  const get = (type: Intl.DateTimeFormatPartTypes) => Number(parts.find((p) => p.type === type)?.value);
  return fromParts(get("year"), get("month"), get("day"));
}

/** The hour (0–23) it currently is in `timeZone`. */
export function hourIn(timeZone: string = DEFAULT_TIMEZONE, now: Date = new Date()): number {
  const hour = new Intl.DateTimeFormat("en-GB", { timeZone, hour: "2-digit", hourCycle: "h23" }).format(now);
  return Number(hour) % 24;
}

export function addDays(date: IsoDate, days: number): IsoDate {
  return fromUtc(fnsAddDays(toUtc(date), days));
}

/** Adds calendar months, clamping to the month's last day (31 Jan + 1 → 28/29 Feb). */
export function addMonths(date: IsoDate, months: number): IsoDate {
  return fromUtc(fnsAddMonths(toUtc(date), months));
}

/** Whole days from `from` to `to` (positive when `to` is later). */
export function daysBetween(from: IsoDate, to: IsoDate): number {
  return differenceInCalendarDays(toUtc(to), toUtc(from));
}

export function compareDates(a: IsoDate, b: IsoDate): number {
  return a < b ? -1 : a > b ? 1 : 0;
}

export const isBefore = (a: IsoDate, b: IsoDate) => a < b;
export const isAfter = (a: IsoDate, b: IsoDate) => a > b;
export const minDate = (a: IsoDate, b: IsoDate): IsoDate => (a <= b ? a : b);
export const maxDate = (a: IsoDate, b: IsoDate): IsoDate => (a >= b ? a : b);

export function startOfMonth(date: IsoDate): IsoDate {
  const { year, month } = dateParts(date);
  return fromParts(year, month, 1);
}

export function endOfMonth(date: IsoDate): IsoDate {
  const { year, month } = dateParts(date);
  return fromParts(year, month, daysInMonth(year, month));
}

/** The given day in a month, clamped to the month's length (31 → 30 in April). */
export function clampedDay(year: number, month: number, day: number): IsoDate {
  return fromParts(year, month, Math.min(day, daysInMonth(year, month)));
}

/** 0 = Sunday … 6 = Saturday */
export function dayOfWeek(date: IsoDate): number {
  return toUtc(date).getUTCDay();
}

/** Month index that is stable across years: year × 12 + (month − 1). */
export function monthIndex(date: IsoDate): number {
  const { year, month } = dateParts(date);
  return year * 12 + (month - 1);
}

export function fromMonthIndex(index: number, day = 1): IsoDate {
  const year = Math.floor(index / 12);
  const month = (index % 12) + 1;
  return clampedDay(year, month, day);
}

export interface DateRange {
  /** Inclusive */
  start: IsoDate;
  /** Inclusive */
  end: IsoDate;
}

export function inRange(date: IsoDate, range: DateRange): boolean {
  return date >= range.start && date <= range.end;
}

export function rangeLengthInDays(range: DateRange): number {
  return daysBetween(range.start, range.end) + 1;
}

export type DateFormatPreference = "DD/MM/YYYY" | "MM/DD/YYYY" | "YYYY-MM-DD" | "D MMM YYYY";

export const DATE_FORMATS: readonly DateFormatPreference[] = ["D MMM YYYY", "DD/MM/YYYY", "MM/DD/YYYY", "YYYY-MM-DD"];

const MONTHS_SHORT = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"] as const;
const MONTHS_LONG = [
  "January",
  "February",
  "March",
  "April",
  "May",
  "June",
  "July",
  "August",
  "September",
  "October",
  "November",
  "December",
] as const;

export function monthName(month: number, style: "short" | "long" = "long"): string {
  return (style === "short" ? MONTHS_SHORT : MONTHS_LONG)[month - 1] ?? "";
}

/** Formats a date-only value without touching timezones. */
export function formatDate(date: IsoDate, format: DateFormatPreference = "D MMM YYYY"): string {
  const { year, month, day } = dateParts(date);
  const dd = String(day).padStart(2, "0");
  const mm = String(month).padStart(2, "0");
  switch (format) {
    case "DD/MM/YYYY":
      return `${dd}/${mm}/${year}`;
    case "MM/DD/YYYY":
      return `${mm}/${dd}/${year}`;
    case "YYYY-MM-DD":
      return date;
    case "D MMM YYYY":
      return `${day} ${monthName(month, "short")} ${year}`;
  }
}

/** "11 Dec" — compact form for timelines. */
export function formatDayMonth(date: IsoDate): string {
  const { month, day } = dateParts(date);
  return `${day} ${monthName(month, "short")}`;
}

const WEEKDAYS_SHORT = ["Sun", "Mon", "Tue", "Wed", "Thu", "Fri", "Sat"] as const;

export function weekdayName(date: IsoDate): string {
  return WEEKDAYS_SHORT[dayOfWeek(date)] ?? "";
}

/** "in 3 days", "today", "2 days ago" */
export function relativeDays(date: IsoDate, today: IsoDate): string {
  const diff = daysBetween(today, date);
  if (diff === 0) return "today";
  if (diff === 1) return "tomorrow";
  if (diff === -1) return "yesterday";
  return diff > 0 ? `in ${diff} days` : `${-diff} days ago`;
}
