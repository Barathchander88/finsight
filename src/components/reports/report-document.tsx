import { TrendChart } from "@/components/charts/trend-chart";
import { Money } from "@/components/shared/money";
import { Table, TableBody, TableCell, TableFooter, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { type DateFormatPreference, type DateRange, formatDate } from "@/lib/finance/dates";
import { formatBasisPoints, formatRatio } from "@/lib/finance/ratio";
import type { CellValue, ColumnUnit, ReportColumn, ReportDocument, ReportMetric, ReportSection } from "@/lib/reports/build";
import { cn } from "@/lib/utils";
import { displayCellText } from "@/lib/views/reports";

interface Format {
  currency: string;
  locale: string;
  dateFormat: DateFormatPreference;
}

/** Columns that only make sense when comparing periods. */
const COMPARISON_KEYS = new Set(["previous", "change"]);

/**
 * One report rendered for the screen or for print: headline metrics, each
 * section as a table (with a chart when the section has one) and the notes on
 * how the figures were calculated. Every figure comes from buildReport().
 */
export function ReportDocumentView({
  doc,
  format,
  compare,
  print = false,
}: {
  doc: ReportDocument;
  format: Format;
  compare: boolean;
  print?: boolean;
}) {
  return (
    <div className="flex flex-col gap-6">
      <dl className={cn("grid gap-3", print ? "grid-cols-3" : "sm:grid-cols-2 lg:grid-cols-4")}>
        {doc.metrics.map((m) => (
          <MetricCard key={m.label} metric={m} format={format} compare={compare} comparisonLabel={doc.comparison.label} />
        ))}
      </dl>

      {doc.sections.map((s) => (
        <SectionView key={s.id} section={s} format={format} compare={compare} print={print} />
      ))}

      <section aria-labelledby="report-notes" className="rounded-lg border border-dashed p-5">
        <h2 id="report-notes" className="text-[15px] font-semibold">
          How these figures were calculated
        </h2>
        <ul className="mt-2 list-disc space-y-1 pl-5 text-sm text-muted-foreground">
          {doc.notes.map((n) => (
            <li key={n}>{n}</li>
          ))}
        </ul>
      </section>
    </div>
  );
}

function MetricValue({ value, unit, format }: { value: number | null; unit: ReportMetric["unit"]; format: Format }) {
  if (value === null) return <span className="text-muted-foreground/60">—</span>;
  if (unit === "money")
    return <Money minor={value} currency={format.currency} locale={format.locale} display trim={Math.abs(value) >= 10_000_000} />;
  if (unit === "percent") return <span className="figure">{formatBasisPoints(value)}</span>;
  return <span className="figure">{value.toLocaleString(format.locale)}</span>;
}

function MetricCard({
  metric: m,
  format,
  compare,
  comparisonLabel,
}: {
  metric: ReportMetric;
  format: Format;
  compare: boolean;
  comparisonLabel: string;
}) {
  const change =
    m.unit === "percent"
      ? m.pointChange !== null && m.pointChange !== undefined
        ? { text: `${m.pointChange >= 0 ? "+" : "−"}${(Math.abs(m.pointChange) / 100).toFixed(1)} pts`, sign: Math.sign(m.pointChange) }
        : null
      : m.change?.available
        ? { text: formatRatio(m.change, 1, "always") ?? "", sign: Math.sign(m.change.basisPoints) }
        : null;
  const good = change && m.upIsGood !== undefined && change.sign !== 0 ? change.sign > 0 === m.upIsGood : null;

  return (
    <div className="flex min-w-0 flex-col rounded-lg border bg-card p-4">
      <dt className="text-[13px] font-medium text-muted-foreground">{m.label}</dt>
      <dd className="mt-2 text-[1.35rem] leading-none tracking-tight">
        <MetricValue value={m.value} unit={m.unit} format={format} />
      </dd>
      {compare && m.previous !== undefined && (
        <dd className="mt-2 flex flex-wrap items-baseline gap-x-2 text-xs text-muted-foreground">
          <span>
            {comparisonLabel}: <MetricValue value={m.previous ?? null} unit={m.unit} format={format} />
          </span>
          {change && (
            <span className={cn("font-medium", good === true && "text-income", good === false && "text-expense")}>
              {change.text}
              <span className="sr-only">{good === true ? " (better)" : good === false ? " (worse)" : ""}</span>
            </span>
          )}
        </dd>
      )}
    </div>
  );
}

function SectionView({ section: s, format, compare, print }: { section: ReportSection; format: Format; compare: boolean; print: boolean }) {
  const columns = compare ? s.table.columns : s.table.columns.filter((c) => !COMPARISON_KEYS.has(c.key));
  const chart = s.chart && s.table.rows.length >= 2 && !print ? s.chart : null;
  const totals: Record<string, number> = {};
  if (chart && s.table.total) {
    for (const series of chart.series) {
      const v = s.table.total[series.key];
      if (typeof v === "number") totals[series.key] = v;
    }
  }

  return (
    <section aria-labelledby={`sec-${s.id}`} className="report-section rounded-lg border bg-card p-5">
      <h2 id={`sec-${s.id}`} className="text-[15px] font-semibold">
        {s.title}
      </h2>
      {s.description && <p className="mt-0.5 text-[13px] text-muted-foreground">{s.description}</p>}
      {s.table.rows.length === 0 ? (
        <p className="py-6 text-center text-sm text-muted-foreground">{s.empty ?? "Nothing recorded in this period."}</p>
      ) : (
        <>
          {chart && (
            <TrendChart
              className="mt-4"
              kind={chart.kind}
              title={s.title}
              summary={`${chart.series.map((x) => x.label).join(" and ")} for ${s.table.rows.length} ${chart.x === "month" ? "months" : "points"}.`}
              data={s.table.rows}
              xKey={chart.x}
              series={chart.series.map((x, i) => ({ key: x.key, label: x.label, color: i }))}
              currency={format.currency}
              locale={format.locale}
              legendTotals={Object.keys(totals).length > 0 ? totals : undefined}
              zeroLine={chart.kind === "line"}
            />
          )}
          <div className="mt-4 overflow-x-auto">
            <Table>
              <TableHeader>
                <TableRow>
                  {columns.map((c) => (
                    <TableHead key={c.key} numeric={c.unit !== "text" && c.unit !== "date"}>
                      {c.label}
                    </TableHead>
                  ))}
                </TableRow>
              </TableHeader>
              <TableBody>
                {s.table.rows.map((r, i) => (
                  <TableRow key={String(r.id ?? i)}>
                    {columns.map((c) => (
                      <Cell key={c.key} column={c} value={r[c.key] ?? null} format={format} />
                    ))}
                  </TableRow>
                ))}
              </TableBody>
              {s.table.total && (
                <TableFooter>
                  <TableRow className="font-semibold">
                    {columns.map((c) => (
                      <Cell key={c.key} column={c} value={s.table.total![c.key] ?? null} format={format} />
                    ))}
                  </TableRow>
                </TableFooter>
              )}
            </Table>
          </div>
        </>
      )}
    </section>
  );
}

function Cell({ column, value, format }: { column: ReportColumn; value: CellValue; format: Format }) {
  const numeric = column.unit !== "text" && column.unit !== "date";
  return (
    <TableCell numeric={numeric}>
      {column.unit === "money" && typeof value === "number" ? (
        <Money minor={value} currency={format.currency} locale={format.locale} tone={value < 0 ? "auto" : "default"} />
      ) : (
        cellText(value, column.unit, format.dateFormat)
      )}
    </TableCell>
  );
}

function cellText(value: CellValue, unit: ColumnUnit, dateFormat: DateFormatPreference): string {
  return displayCellText(value, unit, { dateFormat });
}

/** "1 Dec 2026 – 31 Dec 2026" in the user's date format. */
export function rangeText(range: DateRange, dateFormat: DateFormatPreference): string {
  return `${formatDate(range.start, dateFormat)} – ${formatDate(range.end, dateFormat)}`;
}
