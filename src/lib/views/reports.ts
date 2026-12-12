/**
 * The Reports module's URL state and cell formatting. Pure functions: the same
 * code runs on the server (rendering, print) and in the browser (CSV export).
 */
import { toCsv } from "@/lib/csv/csv";
import { type DateFormatPreference, type DateRange, type IsoDate, addDays, formatDate, isIsoDate } from "@/lib/finance/dates";
import { toDecimalString } from "@/lib/finance/money";
import {
  fiscalYearLabel,
  fiscalYearRange,
  isPeriodPreset,
  periodFromSearchParams,
  resolvePeriod,
  type ResolvedPeriod,
} from "@/lib/finance/periods";
import { formatBasisPoints } from "@/lib/finance/ratio";
import { type CellValue, type ColumnUnit, isReportType, type ReportDocument, type ReportType, reportToCsvRows } from "@/lib/reports/build";

export type SearchParams = Record<string, string | string[] | undefined>;

const first = (v: string | string[] | undefined) => (Array.isArray(v) ? v[0] : v);

export const DEFAULT_REPORT: ReportType = "statement";

export function reportTypeFromParams(params: SearchParams): ReportType {
  const raw = first(params.type);
  return isReportType(raw) ? raw : DEFAULT_REPORT;
}

/** Comparison columns and metric deltas are shown only when asked for (?compare=1). */
export function compareFromParams(params: SearchParams): boolean {
  return first(params.compare) === "1";
}

/**
 * The report period from the URL. A custom range that is exactly one
 * financial year (for example "Last FY") is treated as that financial year,
 * so it gets the financial-year title and a year-on-year comparison.
 */
export function reportPeriodFromParams(
  params: SearchParams,
  today: IsoDate,
  prefs: { defaultPeriod: string; fiscalYearStartMonth: number },
): ResolvedPeriod {
  const fallback = isPeriodPreset(prefs.defaultPeriod) ? prefs.defaultPeriod : "this-month";
  const selection = periodFromSearchParams(params, fallback);
  const period = resolvePeriod(selection.preset, today, { fiscalYearStartMonth: prefs.fiscalYearStartMonth, custom: selection.custom });
  if (period.preset === "custom") {
    const fy = fiscalYearRange(period.start, prefs.fiscalYearStartMonth);
    if (fy.start === period.start && fy.end === period.end) {
      return { preset: "financial-year", start: fy.start, end: fy.end, label: fiscalYearLabel(fy), months: 12 };
    }
  }
  return period;
}

export interface PeriodShortcut {
  id: "this-month" | "previous-month" | "financial-year" | "last-financial-year" | "this-year" | "last-6-months";
  label: string;
  /** Search params that select it (period, and from/to for custom ranges). */
  params: Record<string, string>;
  range: DateRange;
}

export function reportPeriodShortcuts(today: IsoDate, fiscalYearStartMonth: number): PeriodShortcut[] {
  const r = (preset: "this-month" | "previous-month" | "financial-year" | "this-year" | "last-6-months") =>
    resolvePeriod(preset, today, { fiscalYearStartMonth });
  const thisFy = fiscalYearRange(today, fiscalYearStartMonth);
  const lastFy = fiscalYearRange(addDays(thisFy.start, -1), fiscalYearStartMonth);
  const preset = (id: Exclude<PeriodShortcut["id"], "last-financial-year">, label: string): PeriodShortcut => {
    const p = r(id);
    return { id, label, params: { period: id }, range: { start: p.start, end: p.end } };
  };
  return [
    preset("this-month", "This month"),
    preset("previous-month", "Last month"),
    preset("last-6-months", "Last 6 months"),
    preset("financial-year", `This FY (${fiscalYearLabel(thisFy)})`),
    {
      id: "last-financial-year",
      label: `Last FY (${fiscalYearLabel(lastFy)})`,
      params: { period: "custom", from: lastFy.start, to: lastFy.end },
      range: lastFy,
    },
    preset("this-year", "This calendar year"),
  ];
}

/** Which shortcut (if any) a resolved period matches. */
export function activeShortcut(period: ResolvedPeriod, shortcuts: readonly PeriodShortcut[]): PeriodShortcut["id"] | "custom" {
  const match = shortcuts.find((s) => s.range.start === period.start && s.range.end === period.end);
  return match?.id ?? "custom";
}

/** Query string for a report link, keeping only the report's own state. */
export function reportQuery(state: { type: ReportType; period: Record<string, string>; compare: boolean }): string {
  const q = new URLSearchParams({ type: state.type, ...state.period });
  if (state.compare) q.set("compare", "1");
  return q.toString();
}

/** The period part of the URL, kept as given (to rebuild links and the print view). */
export function periodParams(params: SearchParams): Record<string, string> {
  const out: Record<string, string> = {};
  for (const key of ["period", "from", "to"] as const) {
    const v = first(params[key]);
    if (v) out[key] = v;
  }
  return out;
}

export interface CellFormat {
  currency: string;
  locale: string;
  dateFormat: DateFormatPreference;
}

/** Cell text for CSV: plain decimals (no symbols or grouping) so spreadsheets can sum them. */
export function csvCellText(value: CellValue, unit: ColumnUnit, currency: string): string {
  if (value === null || value === undefined) return "";
  if (typeof value === "string") return value;
  switch (unit) {
    case "money":
      return toDecimalString(value, currency);
    case "percent":
      return (value / 100).toFixed(2);
    default:
      return String(value);
  }
}

/** Cell text for the screen and print (money is rendered by <Money> instead). */
export function displayCellText(value: CellValue, unit: ColumnUnit, f: Pick<CellFormat, "dateFormat">): string {
  if (value === null || value === undefined) return "—";
  if (typeof value === "string") return unit === "date" && isIsoDate(value) ? formatDate(value, f.dateFormat) : value;
  if (unit === "percent") return formatBasisPoints(value);
  if (unit === "count") return value.toLocaleString("en-IN");
  return String(value);
}

export function reportCsv(doc: ReportDocument): string {
  const rows = reportToCsvRows(doc, (v, unit) => csvCellText(v, unit, doc.currency));
  const [head = [], ...rest] = rows;
  return toCsv(head, rest);
}

export function reportFilename(doc: ReportDocument, extension: "csv" | "pdf" = "csv"): string {
  return `finsight-${doc.type}-${doc.period.start}-to-${doc.period.end}.${extension}`;
}
