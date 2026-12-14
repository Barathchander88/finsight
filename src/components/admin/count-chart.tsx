"use client";

import { Bar, BarChart, CartesianGrid, ResponsiveContainer, Tooltip, XAxis, YAxis } from "recharts";
import { ChartFrame, LegendRow, SERIES_COLORS } from "@/components/charts/chart-kit";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { fmtCount } from "./format";

interface CountChartProps {
  title: string;
  summary: string;
  rows: ReadonlyArray<{ label: string; value: number }>;
  seriesLabel: string;
  /** Index into the fixed series colours. */
  color?: number;
  xLabel?: string;
  height?: number;
}

/**
 * Counts by day or by category on one axis: thin bars with rounded tops, a
 * hover tooltip, the total in the legend, and a table view of the same numbers.
 */
export function CountChart({ title, summary, rows, seriesLabel, color = 0, xLabel = "Day", height = 220 }: CountChartProps) {
  const fill = SERIES_COLORS[color % SERIES_COLORS.length];
  const total = rows.reduce((s, r) => s + r.value, 0);
  return (
    <ChartFrame
      title={title}
      summary={summary}
      legend={<LegendRow items={[{ label: seriesLabel, color, value: fmtCount(total) }]} />}
      table={
        <Table>
          <TableHeader>
            <TableRow>
              <TableHead>{xLabel}</TableHead>
              <TableHead numeric>{seriesLabel}</TableHead>
            </TableRow>
          </TableHeader>
          <TableBody>
            {rows.map((r) => (
              <TableRow key={r.label}>
                <TableCell>{r.label}</TableCell>
                <TableCell numeric>{fmtCount(r.value)}</TableCell>
              </TableRow>
            ))}
          </TableBody>
        </Table>
      }
    >
      <ResponsiveContainer width="100%" height={height}>
        <BarChart
          data={rows as Array<{ label: string; value: number }>}
          margin={{ top: 4, right: 4, bottom: 0, left: -16 }}
          barCategoryGap={2}
        >
          <CartesianGrid vertical={false} stroke="var(--border)" strokeDasharray="0" />
          <XAxis
            dataKey="label"
            tickLine={false}
            axisLine={false}
            tick={{ fontSize: 11, fill: "var(--muted-foreground)" }}
            minTickGap={16}
          />
          <YAxis
            allowDecimals={false}
            tickLine={false}
            axisLine={false}
            width={44}
            tick={{ fontSize: 11, fill: "var(--muted-foreground)" }}
          />
          <Tooltip
            cursor={{ fill: "var(--muted)", opacity: 0.5 }}
            content={({ active, payload, label }) =>
              active && payload?.length ? (
                <div className="rounded-lg border bg-popover px-3 py-2 text-xs text-popover-foreground shadow-float">
                  <p className="mb-1 font-medium">{String(label)}</p>
                  <p className="flex items-center gap-1.5">
                    <span aria-hidden className="inline-block size-2 rounded-[2px]" style={{ background: fill }} />
                    <span className="text-muted-foreground">{seriesLabel}</span>
                    <span className="ml-auto pl-3 font-medium">{fmtCount(Number(payload[0]!.value ?? 0))}</span>
                  </p>
                </div>
              ) : null
            }
          />
          <Bar dataKey="value" fill={fill} radius={[4, 4, 0, 0]} maxBarSize={28} />
        </BarChart>
      </ResponsiveContainer>
    </ChartFrame>
  );
}
