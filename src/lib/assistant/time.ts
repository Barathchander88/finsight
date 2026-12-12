/**
 * Time phrases → date ranges, in the user's own calendar (their "today" and
 * financial-year start). "in October" means the most recent October that has
 * started; a range never reaches past the end of the period named.
 */
import {
  addDays,
  addMonths,
  type DateRange,
  dateParts,
  dayOfWeek,
  endOfMonth,
  formatDate,
  fromParts,
  type IsoDate,
  isIsoDate,
  monthName,
  startOfMonth,
} from "@/lib/finance/dates";
import { fiscalYearLabel, fiscalYearRange } from "@/lib/finance/periods";

export interface TimeRange extends DateRange {
  label: string;
  /** The question named the period (false = the default, this month). */
  explicit: boolean;
  /** A whole calendar month, so "the month before" is well defined. */
  wholeMonth: boolean;
}

const MONTHS: Record<string, number> = {
  jan: 1,
  january: 1,
  feb: 2,
  february: 2,
  mar: 3,
  march: 3,
  apr: 4,
  april: 4,
  may: 5,
  jun: 6,
  june: 6,
  jul: 7,
  july: 7,
  aug: 8,
  august: 8,
  sep: 9,
  sept: 9,
  september: 9,
  oct: 10,
  october: 10,
  nov: 11,
  november: 11,
  dec: 12,
  december: 12,
};
const MONTH_WORD =
  "(jan(?:uary)?|feb(?:ruary)?|mar(?:ch)?|apr(?:il)?|may|june?|july?|aug(?:ust)?|sept?(?:ember)?|oct(?:ober)?|nov(?:ember)?|dec(?:ember)?)";
const WORD_NUMBERS: Record<string, number> = {
  one: 1,
  two: 2,
  three: 3,
  four: 4,
  five: 5,
  six: 6,
  seven: 7,
  eight: 8,
  nine: 9,
  ten: 10,
  twelve: 12,
};

export function monthLabel(start: IsoDate): string {
  const { year, month } = dateParts(start);
  return `${monthName(month)} ${year}`;
}

export function rangeLabel(r: DateRange): string {
  if (r.start === startOfMonth(r.start) && r.end === endOfMonth(r.start)) return monthLabel(r.start);
  if (r.start === r.end) return formatDate(r.start);
  return `${formatDate(r.start)} – ${formatDate(r.end)}`;
}

export function monthRange(year: number, month: number, explicit = true): TimeRange {
  const start = fromParts(year, month, 1);
  return { start, end: endOfMonth(start), label: monthLabel(start), explicit, wholeMonth: true };
}

function make(start: IsoDate, end: IsoDate, label?: string): TimeRange {
  const wholeMonth = start === startOfMonth(start) && end === endOfMonth(start);
  return { start, end, label: label ?? rangeLabel({ start, end }), explicit: true, wholeMonth };
}

/** The most recent occurrence of `month` that has started by `today`. */
function recentYear(month: number, today: IsoDate): number {
  const t = dateParts(today);
  return month <= t.month ? t.year : t.year - 1;
}

function num(word: string | undefined): number | null {
  if (!word) return null;
  if (/^\d+$/.test(word)) return Number(word);
  return WORD_NUMBERS[word] ?? null;
}

/** "1 nov", "nov 1", "1 nov 2026", "1/11/2026", "2026-11-01" → a date, or null. */
export function parseDay(text: string, today: IsoDate, yearHint?: number): IsoDate | null {
  const t = text.trim();
  if (isIsoDate(t)) return t as IsoDate;
  let m = /^(\d{1,2})[/.-](\d{1,2})[/.-](\d{2,4})$/.exec(t);
  if (m) {
    const y = m[3]!.length === 2 ? 2000 + Number(m[3]) : Number(m[3]);
    return safeDate(y, Number(m[2]), Number(m[1]));
  }
  m = new RegExp(`^(\\d{1,2})(?:st|nd|rd|th)?\\s+${MONTH_WORD}(?:\\s+(\\d{4}))?$`).exec(t);
  if (m) {
    const month = MONTHS[m[2]!]!;
    return safeDate(m[3] ? Number(m[3]) : (yearHint ?? recentYear(month, today)), month, Number(m[1]));
  }
  m = new RegExp(`^${MONTH_WORD}\\s+(\\d{1,2})(?:st|nd|rd|th)?(?:\\s+(\\d{4}))?$`).exec(t);
  if (m) {
    const month = MONTHS[m[1]!]!;
    return safeDate(m[3] ? Number(m[3]) : (yearHint ?? recentYear(month, today)), month, Number(m[2]));
  }
  return null;
}

function safeDate(year: number, month: number, day: number): IsoDate | null {
  if (month < 1 || month > 12 || day < 1 || year < 1970 || year > 2100) return null;
  const d = fromParts(year, month, 1);
  if (day > dateParts(endOfMonth(d)).day) return null;
  return fromParts(year, month, day);
}

const DAY = String.raw`(?:\d{4}-\d{2}-\d{2}|\d{1,2}[/.-]\d{1,2}[/.-]\d{2,4}|\d{1,2}(?:st|nd|rd|th)?\s+${MONTH_WORD}(?:\s+\d{4})?|${MONTH_WORD}\s+\d{1,2}(?:st|nd|rd|th)?(?:\s+\d{4})?)`;

/**
 * Every period named in the text, in the order they appear. Overlapping
 * phrases resolve to the longest ("last 3 months" is not also "last month").
 */
export function findRanges(q: string, today: IsoDate, fiscalYearStartMonth = 4): TimeRange[] {
  const found: Array<{ at: number; end: number; range: TimeRange }> = [];
  const add = (at: number, len: number, range: TimeRange | null) => {
    if (!range || range.start > range.end) return;
    if (found.some((f) => at < f.end && at + len > f.at)) return;
    found.push({ at, end: at + len, range });
  };
  const scan = (re: RegExp, build: (m: RegExpExecArray) => TimeRange | null) => {
    const g = new RegExp(re.source, "g");
    for (let m = g.exec(q); m; m = g.exec(q)) add(m.index, m[0].length, build(m));
  };
  const t = dateParts(today);

  // Explicit spans first: "between 1 nov and 15 nov", "from 1 nov to 15 nov", "1-15 nov", "since 1 nov".
  scan(new RegExp(`(?:between|from)\\s+(${DAY})\\s+(?:and|to|till|until|-)\\s+(${DAY})`), (m) => {
    const parts = m[0].replace(/^(between|from)\s+/, "").split(/\s+(?:and|to|till|until|-)\s+/);
    const second = parseDay(parts[1] ?? "", today);
    const first = parseDay(parts[0] ?? "", today, second ? dateParts(second).year : undefined);
    return first && second ? make(first, second) : null;
  });
  scan(new RegExp(`\\b(\\d{1,2})\\s*(?:-|to)\\s*(\\d{1,2})\\s+${MONTH_WORD}(?:\\s+(\\d{4}))?`), (m) => {
    const month = MONTHS[m[3]!]!;
    const year = m[4] ? Number(m[4]) : recentYear(month, today);
    const a = safeDate(year, month, Number(m[1]));
    const b = safeDate(year, month, Number(m[2]));
    return a && b ? make(a, b) : null;
  });
  scan(new RegExp(`\\b(?:since|after)\\s+(${DAY}|${MONTH_WORD})`), (m) => {
    const word = m[1]!;
    const month = MONTHS[word];
    const start = month ? fromParts(recentYear(month, today), month, 1) : parseDay(word, today);
    return start && start <= today ? make(start, today, `since ${formatDate(start)}`) : null;
  });

  // Rolling windows.
  scan(/\b(?:last|past|previous)\s+(\d+|one|two|three|four|five|six|seven|eight|nine|ten|twelve)\s+(day|week|month|year)s?\b/, (m) => {
    const n = num(m[1]);
    if (!n || n > 120) return null;
    const unit = m[2]!;
    if (unit === "day") return make(addDays(today, -(n - 1)), today, `the last ${n} days`);
    if (unit === "week") return make(addDays(today, -(7 * n - 1)), today, `the last ${n} weeks`);
    if (unit === "year") return make(addDays(addMonths(today, -12 * n), 1), today, `the last ${n} years`);
    // "last 3 months": the 3 whole months before this one.
    const start = addMonths(startOfMonth(today), -n);
    return {
      ...make(start, addDays(startOfMonth(today), -1)),
      label: `the last ${n} months (${rangeLabel({ start, end: addDays(startOfMonth(today), -1) })})`,
    };
  });

  scan(/\b(?:this|current)\s+(?:financial|fiscal)\s+year\b|\bthis fy\b|(?<!last |previous )\bfy\b/, () => {
    const r = fiscalYearRange(today, fiscalYearStartMonth);
    return make(r.start, r.end, fiscalYearLabel(r));
  });
  scan(/\b(?:last|previous)\s+(?:financial|fiscal)\s+year\b|\blast fy\b/, () => {
    const cur = fiscalYearRange(today, fiscalYearStartMonth);
    const r = fiscalYearRange(addDays(cur.start, -1), fiscalYearStartMonth);
    return make(r.start, r.end, fiscalYearLabel(r));
  });
  scan(/\bthis\s+year\b|\bso far this year\b|\bytd\b/, () => make(fromParts(t.year, 1, 1), fromParts(t.year, 12, 31), String(t.year)));
  scan(/\b(?:last|previous)\s+year\b/, () => make(fromParts(t.year - 1, 1, 1), fromParts(t.year - 1, 12, 31), String(t.year - 1)));
  scan(/\b(?:this|current)\s+month\b/, () => ({ ...monthRange(t.year, t.month) }));
  scan(/\b(?:last|previous|prev)\s+month\b|\bmonth before\b/, () => {
    const p = dateParts(addMonths(startOfMonth(today), -1));
    return monthRange(p.year, p.month);
  });
  scan(/\bthis\s+week\b/, () => {
    const start = addDays(today, -((dayOfWeek(today) + 6) % 7));
    return make(start, addDays(start, 6), "this week");
  });
  scan(/\b(?:last|previous)\s+week\b/, () => {
    const start = addDays(today, -((dayOfWeek(today) + 6) % 7) - 7);
    return make(start, addDays(start, 6), "last week");
  });
  scan(/\byesterday\b/, () => make(addDays(today, -1), addDays(today, -1), "yesterday"));
  scan(/\btoday\b/, () => make(today, today, "today"));

  // Single days, then plain month names ("in October", "oct 2026").
  scan(new RegExp(`\\b(?:on\\s+)?(${DAY})\\b`), (m) => {
    const d = parseDay(m[1]!, today);
    return d ? make(d, d) : null;
  });
  scan(new RegExp(`\\b${MONTH_WORD}(?:\\s+(\\d{4}))?\\b`), (m) => {
    const word = m[1]!;
    // "may" is also an ordinary word: only a month with a year, or after in/of/for/during.
    if (word === "may" && !m[2] && !/\b(in|of|for|during|since|from)\s+$/.test(q.slice(0, m.index))) return null;
    const month = MONTHS[word]!;
    return monthRange(m[2] ? Number(m[2]) : recentYear(month, today), month);
  });

  return found.sort((a, b) => a.at - b.at).map((f) => f.range);
}

export function defaultRange(today: IsoDate): TimeRange {
  const t = dateParts(today);
  return { ...monthRange(t.year, t.month), explicit: false };
}

/** The first period named, or this month. */
export function parseRange(q: string, today: IsoDate, fiscalYearStartMonth = 4): TimeRange {
  return findRanges(q, today, fiscalYearStartMonth)[0] ?? defaultRange(today);
}

/** The period just before: the previous month for a month, else the same number of days before. */
export function previousRange(r: DateRange): TimeRange {
  if (r.start === startOfMonth(r.start) && r.end === endOfMonth(r.start)) {
    const p = dateParts(addMonths(r.start, -1));
    return monthRange(p.year, p.month);
  }
  if (r.start === startOfMonth(r.start) && r.end === endOfMonth(r.end)) {
    // Whole months (a quarter, a year, "the last 3 months"): the same number of months before.
    const a = dateParts(r.start);
    const b = dateParts(r.end);
    const months = (b.year - a.year) * 12 + (b.month - a.month) + 1;
    const start = addMonths(r.start, -months);
    return make(start, endOfMonth(addMonths(r.end, -months)));
  }
  const days = Math.round((Date.parse(`${r.end}T00:00:00Z`) - Date.parse(`${r.start}T00:00:00Z`)) / 86_400_000) + 1;
  const end = addDays(r.start, -1);
  return make(addDays(end, -(days - 1)), end);
}

/** The whole months from `months` months ago up to the month before today's. */
export function lastFullMonths(today: IsoDate, months: number): TimeRange[] {
  const out: TimeRange[] = [];
  for (let i = months; i >= 1; i--) {
    const p = dateParts(addMonths(startOfMonth(today), -i));
    out.push(monthRange(p.year, p.month));
  }
  return out;
}

/** The question without its time phrases, so "financial year" never reads as the Financial category. */
export function stripTimePhrases(q: string): string {
  return q
    .replace(/\b(?:this|current|last|previous)\s+(?:financial|fiscal)\s+year\b|\b(?:this |last )?fy\b/g, " ")
    .replace(
      /\b(?:last|past|previous)\s+(?:\d+|one|two|three|four|five|six|seven|eight|nine|ten|twelve)\s+(?:day|week|month|year)s?\b/g,
      " ",
    )
    .replace(/\b(?:this|current|last|previous|prev)\s+(?:week|month|year)\b|\b(?:today|yesterday|ytd)\b/g, " ")
    .replace(new RegExp(`\\b(?:between|from|since|after)\\s+${DAY}(?:\\s+(?:and|to|till|until|-)\\s+${DAY})?`, "g"), " ")
    .replace(new RegExp(`\\b${DAY}\\b`, "g"), " ")
    .replace(new RegExp(`\\b${MONTH_WORD}(?:\\s+\\d{4})?\\b`, "g"), (m) => (m === "may" ? m : " "))
    .replace(/\s+/g, " ")
    .trim();
}
