"use client";

import { Bar, BarChart, CartesianGrid, Line, LineChart, ReferenceLine, ResponsiveContainer, Tooltip, XAxis, YAxis } from "recharts";
import { Money } from "@/components/shared/money";
import { ChartFrame, ChartTooltip, compactMoney, LegendRow, SERIES_COLORS, type SeriesDef, SeriesTable } from "./chart-kit";

type Row = Record<string, string | number | null>;

interface TrendChartProps {
  kind: "bars" | "line";
  title: string;
  summary: string;
  data: readonly Row[];
  xKey: string;
  xLabel?: string;
  series: readonly SeriesDef[];
  currency: string;
  locale: string;
  height?: number;
  /** Legend values: totals per series (minor units). */
  legendTotals?: Record<string, number>;
  /** Draw a zero line (for balances that can go negative). */
  zeroLine?: boolean;
  className?: string;
}

/**
 * Month-by-month bars or lines on a single money axis. Grouped bars keep a
 * 2px surface gap; lines are 2px with no dots except on hover.
 */
export function TrendChart({
  kind,
  title,
  summary,
  data,
  xKey,
  xLabel = "Month",
  series,
  currency,
  locale,
  height = 240,
  legendTotals,
  zeroLine,
  className,
}: TrendChartProps) {
  const color = (s: SeriesDef) => SERIES_COLORS[s.color % SERIES_COLORS.length];
  const tooltip = ({
    active,
    payload,
    label,
  }: {
    active?: boolean;
    payload?: ReadonlyArray<{ dataKey?: unknown; value?: unknown }>;
    label?: unknown;
  }) => {
    if (!active || !payload?.length) return null;
    return (
      <ChartTooltip
        title={String(label)}
        currency={currency}
        locale={locale}
        rows={series.map((s) => ({ label: s.label, color: s.color, minor: Number(payload.find((p) => p.dataKey === s.key)?.value ?? 0) }))}
      />
    );
  };
  const axis = {
    tick: { fontSize: 11, fill: "var(--muted-foreground)" },
    tickLine: false,
    axisLine: false,
  } as const;
  const rows = data as Row[];

  return (
    <ChartFrame
      className={className}
      title={title}
      summary={summary}
      legend={
        series.length > 1 || legendTotals ? (
          <LegendRow
            items={series.map((s) => ({
              label: s.label,
              color: s.color,
              dashed: s.dashed,
              value:
                legendTotals?.[s.key] !== undefined ? (
                  <Money minor={legendTotals[s.key]!} currency={currency} locale={locale} trim />
                ) : undefined,
            }))}
          />
        ) : null
      }
      table={<SeriesTable rows={data} xKey={xKey} xLabel={xLabel} series={series} currency={currency} locale={locale} />}
    >
      <div style={{ height }}>
        <ResponsiveContainer width="100%" height="100%">
          {kind === "bars" ? (
            <BarChart data={rows} barGap={2} barCategoryGap="28%" margin={{ top: 4, right: 4, bottom: 0, left: 0 }}>
              <CartesianGrid vertical={false} stroke="var(--border)" strokeDasharray="0" />
              <XAxis dataKey={xKey} {...axis} />
              <YAxis {...axis} width={56} tickFormatter={(v: number) => compactMoney(v, currency, locale)} />
              <Tooltip cursor={{ fill: "var(--muted)", opacity: 0.6 }} content={tooltip} />
              {zeroLine && <ReferenceLine y={0} stroke="var(--foreground)" strokeOpacity={0.4} />}
              {series.map((s) => (
                <Bar
                  key={s.key}
                  dataKey={s.key}
                  name={s.label}
                  fill={color(s)}
                  radius={[4, 4, 0, 0]}
                  maxBarSize={28}
                  isAnimationActive={false}
                />
              ))}
            </BarChart>
          ) : (
            <LineChart data={rows} margin={{ top: 6, right: 8, bottom: 0, left: 0 }}>
              <CartesianGrid vertical={false} stroke="var(--border)" />
              <XAxis dataKey={xKey} {...axis} minTickGap={24} />
              <YAxis {...axis} width={56} tickFormatter={(v: number) => compactMoney(v, currency, locale)} />
              <Tooltip cursor={{ stroke: "var(--foreground)", strokeOpacity: 0.25 }} content={tooltip} />
              {zeroLine && <ReferenceLine y={0} stroke="var(--expense)" strokeOpacity={0.6} strokeDasharray="4 4" />}
              {series.map((s) => (
                <Line
                  key={s.key}
                  type="monotone"
                  dataKey={s.key}
                  name={s.label}
                  stroke={color(s)}
                  strokeWidth={2}
                  strokeDasharray={s.dashed ? "5 4" : undefined}
                  dot={false}
                  activeDot={{ r: 4, strokeWidth: 2, stroke: "var(--card)" }}
                  isAnimationActive={false}
                />
              ))}
            </LineChart>
          )}
        </ResponsiveContainer>
      </div>
    </ChartFrame>
  );
}
