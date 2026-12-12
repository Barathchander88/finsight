"use client";

/**
 * Chart building blocks (Recharts). Rules from the data-viz method:
 * one axis, fixed series colour order (never cycled), thin marks with rounded
 * data ends, a legend that carries the values, a hover tooltip, and a table
 * view of the same numbers — identity is never colour alone.
 *
 * Axis ticks use compact rupees (₹28K, ₹1.2L). They are approximate labels for
 * reading the scale only; exact figures are in the tooltip, legend and table.
 */
import { Table2 } from "lucide-react";
import { type ReactNode, useId, useState } from "react";
import { Money } from "@/components/shared/money";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { cn } from "@/lib/utils";

/** Series colours in fixed order; CSS variables switch for dark mode. */
export const SERIES_COLORS = [
  "var(--chart-1)",
  "var(--chart-2)",
  "var(--chart-3)",
  "var(--chart-4)",
  "var(--chart-5)",
  "var(--chart-6)",
] as const;

export interface SeriesDef {
  key: string;
  label: string;
  /** Index into SERIES_COLORS, so an entity keeps its colour across filters. */
  color: number;
  dashed?: boolean;
}

const compactCache = new Map<string, Intl.NumberFormat>();
/** Approximate axis label from minor units ("₹28K"). Display only. */
export function compactMoney(minor: number, currency: string, locale: string): string {
  const key = `${locale}|${currency}`;
  let f = compactCache.get(key);
  if (!f) {
    f = new Intl.NumberFormat(locale, { style: "currency", currency, notation: "compact", maximumFractionDigits: 1 });
    compactCache.set(key, f);
  }
  return f.format(minor / 100).replace("-", "−");
}

export function ChartFrame({
  title,
  summary,
  table,
  children,
  className,
  legend,
}: {
  /** What the chart shows (not a conclusion). Read by screen readers. */
  title: string;
  /** One sentence describing the data, for screen readers. */
  summary: string;
  /** The same numbers as a table. */
  table: ReactNode;
  children: ReactNode;
  className?: string;
  legend?: ReactNode;
}) {
  const [asTable, setAsTable] = useState(false);
  const id = useId();
  return (
    <figure className={cn("flex flex-col", className)} aria-labelledby={`${id}-cap`}>
      <figcaption id={`${id}-cap`} className="sr-only">
        {title}. {summary}
      </figcaption>
      <div className="mb-2 flex items-start justify-between gap-3">
        <div className="min-w-0 flex-1">{legend}</div>
        <button
          type="button"
          onClick={() => setAsTable((v) => !v)}
          aria-pressed={asTable}
          className="inline-flex h-7 shrink-0 items-center gap-1.5 rounded-md px-2 text-xs text-muted-foreground hover:bg-muted hover:text-foreground"
        >
          <Table2 className="size-3.5" aria-hidden />
          {asTable ? "Show chart" : "Show table"}
        </button>
      </div>
      {asTable ? <div className="max-h-80 overflow-auto">{table}</div> : <div aria-hidden>{children}</div>}
    </figure>
  );
}

/** Legend entries with their values: identity by swatch + label + figure. */
export function LegendRow({ items }: { items: Array<{ label: string; color: number; value?: ReactNode; dashed?: boolean }> }) {
  return (
    <ul className="flex flex-wrap gap-x-4 gap-y-1">
      {items.map((it) => (
        <li key={it.label} className="flex items-center gap-1.5 text-xs">
          <span
            aria-hidden
            className={cn("inline-block h-2.5 w-2.5 rounded-[3px]", it.dashed && "h-0.5 w-3.5 rounded-none")}
            style={{ background: SERIES_COLORS[it.color % SERIES_COLORS.length] }}
          />
          <span className="text-muted-foreground">{it.label}</span>
          {it.value !== undefined && <span className="font-medium text-foreground">{it.value}</span>}
        </li>
      ))}
    </ul>
  );
}

/** Tooltip body shared by every chart. */
export function ChartTooltip({
  title,
  rows,
  currency,
  locale,
}: {
  title: string;
  rows: Array<{ label: string; color: number; minor: number }>;
  currency: string;
  locale: string;
}) {
  return (
    <div className="min-w-40 rounded-lg border bg-popover px-3 py-2 text-xs text-popover-foreground shadow-float">
      <p className="mb-1.5 font-medium">{title}</p>
      <ul className="space-y-1">
        {rows.map((r) => (
          <li key={r.label} className="flex items-center justify-between gap-4">
            <span className="flex items-center gap-1.5 text-muted-foreground">
              <span
                aria-hidden
                className="inline-block size-2 rounded-[2px]"
                style={{ background: SERIES_COLORS[r.color % SERIES_COLORS.length] }}
              />
              {r.label}
            </span>
            <Money minor={r.minor} currency={currency} locale={locale} className="font-medium" />
          </li>
        ))}
      </ul>
    </div>
  );
}

/** Table fallback for a series chart. */
export function SeriesTable({
  rows,
  xKey,
  xLabel,
  series,
  currency,
  locale,
}: {
  rows: ReadonlyArray<Record<string, string | number | null>>;
  xKey: string;
  xLabel: string;
  series: readonly SeriesDef[];
  currency: string;
  locale: string;
}) {
  return (
    <Table>
      <TableHeader>
        <TableRow>
          <TableHead>{xLabel}</TableHead>
          {series.map((s) => (
            <TableHead key={s.key} numeric>
              {s.label}
            </TableHead>
          ))}
        </TableRow>
      </TableHeader>
      <TableBody>
        {rows.map((r) => (
          <TableRow key={String(r[xKey])}>
            <TableCell>{r[xKey]}</TableCell>
            {series.map((s) => (
              <TableCell key={s.key} numeric>
                {typeof r[s.key] === "number" ? <Money minor={r[s.key] as number} currency={currency} locale={locale} /> : "—"}
              </TableCell>
            ))}
          </TableRow>
        ))}
      </TableBody>
    </Table>
  );
}
