import { Info } from "lucide-react";
import { CalcSlipPopover } from "@/components/shared/calc-slip";
import { Money } from "@/components/shared/money";
import type { NetWorth } from "@/lib/calculations/net-worth";
import { formatDate, type IsoDate } from "@/lib/finance/dates";
import { formatBasisPoints, ratio } from "@/lib/finance/ratio";
import type { CalcSlip, Kpi } from "@/lib/overview/build-overview";
import { cn } from "@/lib/utils";

/** Banknote palette, fixed order; a seventh account or later folds into "Other" (stone). */
const SERIES = ["bg-chart-1", "bg-chart-2", "bg-chart-3", "bg-chart-4", "bg-chart-5", "bg-chart-6"] as const;
const OTHER = "bg-chart-other";
const MAX_SEGMENTS = 6;

/**
 * Headline net worth with the shape of what you own: one segmented bar for
 * assets (fixed colour order, "Other" after five) and the debts beneath it.
 * The legend doubles as the data table.
 */
export function NetWorthPanel({
  worth,
  slip,
  kpi,
  today,
  currency,
  locale,
  className,
}: {
  worth: NetWorth;
  slip: CalcSlip;
  kpi: Kpi;
  today: IsoDate;
  currency: string;
  locale: string;
  className?: string;
}) {
  const positive = worth.assets.filter((a) => a.amountMinor > 0).sort((a, b) => b.amountMinor - a.amountMinor);
  const head = positive.slice(0, MAX_SEGMENTS - (positive.length > MAX_SEGMENTS ? 1 : 0));
  const rest = positive.slice(head.length);
  const segments = [
    ...head.map((a) => ({ id: a.id, label: a.label, minor: a.amountMinor, note: a.note })),
    ...(rest.length > 0
      ? [{ id: "other", label: `Other (${rest.length})`, minor: rest.reduce((s, a) => s + a.amountMinor, 0), note: undefined }]
      : []),
  ];
  const total = segments.reduce((s, a) => s + a.minor, 0);
  const owed = worth.liabilities.reduce((s, l) => s + l.amountMinor, 0);
  const change = kpi.change?.available ? kpi.change.basisPoints : null;

  return (
    <section aria-labelledby="net-worth-title" className={cn("min-w-0 border-t border-rule pt-5", className)}>
      <div>
        <div className="flex items-start justify-between gap-3">
          <div>
            <h2 id="net-worth-title" className="text-[17px] leading-snug font-semibold">
              Net worth
            </h2>
            <p className="mt-0.5 text-[13px] text-muted-foreground">As of {formatDate(today)}</p>
          </div>
          <CalcSlipPopover slip={slip} currency={currency} locale={locale} />
        </div>

        <p className="mt-3 text-[2rem] leading-none tracking-[-0.02em]">
          <Money minor={worth.netWorthMinor} currency={currency} locale={locale} display tone="auto" />
        </p>
        <p className="mt-2.5 text-[13px] text-muted-foreground">
          <Money minor={worth.assetsMinor} currency={currency} locale={locale} trim className="font-medium text-foreground" /> owned minus{" "}
          <Money minor={worth.liabilitiesMinor} currency={currency} locale={locale} trim className="font-medium text-foreground" /> owed
          {change !== null && (
            <>
              {". "}
              {change === 0 ? "Unchanged" : change > 0 ? "Up" : "Down"} {change !== 0 && formatBasisPoints(Math.abs(change), 1)} since{" "}
              {kpi.comparisonLabel}.
            </>
          )}
        </p>

        {total > 0 && (
          <div className="mt-5">
            <div className="flex h-3 w-full gap-[2px] overflow-hidden rounded-full" role="img" aria-label="What you own, by account">
              {segments.map((segment, index) => (
                <div
                  key={segment.id}
                  className={cn("h-full first:rounded-l-full last:rounded-r-full", segment.id === "other" ? OTHER : SERIES[index])}
                  style={{ width: `${Math.max((segment.minor / total) * 100, 1.5)}%` }}
                  title={segment.label}
                />
              ))}
            </div>
            <table className="mt-4 w-full text-[13px]">
              <caption className="sr-only">Assets and liabilities counted in net worth</caption>
              <tbody>
                {segments.map((segment, index) => {
                  const share = ratio(segment.minor, total);
                  return (
                    <tr key={segment.id} className="border-b border-rule last:border-0">
                      <th scope="row" className="py-2 pr-2 text-left font-normal">
                        <span className="flex items-center gap-2.5">
                          <span
                            aria-hidden
                            className={cn("size-2.5 shrink-0 rounded-[3px]", segment.id === "other" ? OTHER : SERIES[index])}
                          />
                          <span className="truncate">{segment.label}</span>
                          {segment.note && (
                            <span title={segment.note} className="text-muted-foreground">
                              <Info className="size-3.5" aria-label={segment.note} />
                            </span>
                          )}
                        </span>
                      </th>
                      <td className="tabular w-14 py-2 text-right text-muted-foreground">
                        {share.available ? formatBasisPoints(share.basisPoints, 0) : ""}
                      </td>
                      <td className="w-32 py-2 text-right font-medium">
                        <Money minor={segment.minor} currency={currency} locale={locale} trim />
                      </td>
                    </tr>
                  );
                })}
                {worth.liabilities.map((l) => (
                  <tr key={l.id} className="border-b border-rule last:border-0">
                    <th scope="row" className="py-2 pr-2 text-left font-normal">
                      <span className="flex items-center gap-2.5">
                        <span aria-hidden className="size-2.5 shrink-0 rounded-[3px] border-2 border-expense" />
                        <span className="truncate">{l.label}</span>
                        <span className="text-xs text-muted-foreground">owed</span>
                      </span>
                    </th>
                    <td className="py-2" />
                    <td className="py-2 text-right font-medium text-expense">
                      <Money minor={-l.amountMinor} currency={currency} locale={locale} trim />
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
            {owed === 0 && worth.liabilities.length === 0 && <p className="mt-2 text-xs text-muted-foreground">No debts recorded.</p>}
          </div>
        )}
      </div>
    </section>
  );
}
