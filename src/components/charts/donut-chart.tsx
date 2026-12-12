"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { Cell, Pie, PieChart, ResponsiveContainer, Tooltip } from "recharts";
import { Money } from "@/components/shared/money";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { formatBasisPoints } from "@/lib/finance/ratio";
import { ChartFrame, ChartTooltip, SERIES_COLORS } from "./chart-kit";

export interface DonutSlice {
  id: string;
  label: string;
  minor: number;
  /** Share in basis points. */
  shareBp: number;
  /** Where selecting the slice goes (e.g. filtered transactions). */
  href?: string;
}

/**
 * Shares of a whole. At most five named slices get colours in fixed order;
 * the rest fold into "Other" (never a generated sixth hue). The legend lists
 * every slice with its amount and share and is the primary way to navigate.
 */
export function DonutChart({
  title,
  summary,
  slices,
  totalMinor,
  totalLabel,
  currency,
  locale,
  maxSlices = 5,
  labelColumn = "Category",
}: {
  title: string;
  summary: string;
  slices: readonly DonutSlice[];
  totalMinor: number;
  totalLabel: string;
  currency: string;
  locale: string;
  maxSlices?: number;
  /** Header of the first column in the table view. */
  labelColumn?: string;
}) {
  const router = useRouter();
  const top = slices.slice(0, maxSlices);
  const rest = slices.slice(maxSlices);
  const shown: Array<DonutSlice & { color: number | null }> = top.map((s, i) => ({ ...s, color: i }));
  if (rest.length) {
    shown.push({
      id: "other",
      label: `Other (${rest.length})`,
      minor: rest.reduce((a, s) => a + s.minor, 0),
      shareBp: rest.reduce((a, s) => a + s.shareBp, 0),
      color: null,
    });
  }
  const fill = (c: number | null) => (c === null ? "var(--muted-foreground)" : SERIES_COLORS[c % SERIES_COLORS.length]);

  return (
    <ChartFrame
      title={title}
      summary={summary}
      table={
        <Table>
          <TableHeader>
            <TableRow>
              <TableHead>{labelColumn}</TableHead>
              <TableHead numeric>Amount</TableHead>
              <TableHead numeric>Share</TableHead>
            </TableRow>
          </TableHeader>
          <TableBody>
            {slices.map((s) => (
              <TableRow key={s.id}>
                <TableCell>{s.label}</TableCell>
                <TableCell numeric>
                  <Money minor={s.minor} currency={currency} locale={locale} />
                </TableCell>
                <TableCell numeric>{formatBasisPoints(s.shareBp, 1)}</TableCell>
              </TableRow>
            ))}
          </TableBody>
        </Table>
      }
    >
      <div className="grid items-center gap-4 sm:grid-cols-[180px_1fr]">
        <div className="relative mx-auto size-[180px]">
          <ResponsiveContainer width="100%" height="100%">
            <PieChart>
              <Pie
                data={shown}
                dataKey="minor"
                nameKey="label"
                innerRadius={58}
                outerRadius={86}
                paddingAngle={1.5}
                stroke="var(--card)"
                strokeWidth={2}
                isAnimationActive={false}
                onClick={(_, index) => {
                  const href = shown[index]?.href;
                  if (href) router.push(href);
                }}
              >
                {shown.map((s) => (
                  <Cell key={s.id} fill={fill(s.color)} className={s.href ? "cursor-pointer" : undefined} />
                ))}
              </Pie>
              <Tooltip
                content={({ active, payload }) => {
                  const p = payload?.[0]?.payload as (DonutSlice & { color: number | null }) | undefined;
                  if (!active || !p) return null;
                  return (
                    <ChartTooltip
                      title={`${p.label} · ${formatBasisPoints(p.shareBp, 1)}`}
                      currency={currency}
                      locale={locale}
                      rows={[{ label: "Spent", color: p.color ?? 0, minor: p.minor }]}
                    />
                  );
                }}
              />
            </PieChart>
          </ResponsiveContainer>
          <div className="pointer-events-none absolute inset-0 flex flex-col items-center justify-center text-center">
            <span className="text-[11px] text-muted-foreground">{totalLabel}</span>
            <Money minor={totalMinor} currency={currency} locale={locale} trim display className="text-lg" />
          </div>
        </div>
        <ul className="flex flex-col gap-0.5">
          {shown.map((s) => {
            const body = (
              <>
                <span className="flex min-w-0 items-center gap-2">
                  <span aria-hidden className="size-2.5 shrink-0 rounded-[3px]" style={{ background: fill(s.color) }} />
                  <span className="truncate">{s.label}</span>
                </span>
                <span className="flex shrink-0 items-baseline gap-2">
                  <Money minor={s.minor} currency={currency} locale={locale} trim className="font-medium" />
                  <span className="tabular w-12 text-right text-xs text-muted-foreground">{formatBasisPoints(s.shareBp, 0)}</span>
                </span>
              </>
            );
            return (
              <li key={s.id}>
                {s.href ? (
                  <Link href={s.href} className="flex items-center justify-between gap-3 rounded-md px-2 py-1.5 text-sm hover:bg-muted">
                    {body}
                  </Link>
                ) : (
                  <div className="flex items-center justify-between gap-3 px-2 py-1.5 text-sm">{body}</div>
                )}
              </li>
            );
          })}
        </ul>
      </div>
    </ChartFrame>
  );
}
