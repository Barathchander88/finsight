"use client";

import { ArrowDownLeft, ArrowUpRight } from "lucide-react";
import { useState } from "react";
import { Money } from "@/components/shared/money";
import type { CashPlan, ScheduledEvent } from "@/lib/calculations/cash-plan";
import { addDays, dateParts, daysBetween, formatDayMonth, type IsoDate, relativeDays, weekdayName } from "@/lib/finance/dates";
import { cn } from "@/lib/utils";

/**
 * The next 30 days as a strip: pay above the line (emerald, arrow in),
 * commitments below (coral, arrow out). Each day is a focusable hit target
 * with a tooltip; the list beneath is the accessible table view.
 */
export function MoneyCalendar({ plan, today, currency, locale }: { plan: CashPlan; today: IsoDate; currency: string; locale: string }) {
  const days = Array.from({ length: 30 }, (_, i) => addDays(today, i));
  const byDate = new Map<string, ScheduledEvent[]>();
  for (const event of plan.events) byDate.set(event.date, [...(byDate.get(event.date) ?? []), event]);
  const max = Math.max(1, ...days.map((d) => Math.max(...(byDate.get(d) ?? []).map((e) => e.amountMinor), 0)));
  const [hover, setHover] = useState<IsoDate | null>(null);
  const hovered = hover ? byDate.get(hover) : undefined;

  if (plan.events.length === 0) {
    return (
      <div className="flex h-40 flex-col items-center justify-center rounded-xl border border-dashed text-center">
        <p className="text-sm font-medium">Nothing scheduled in the next 30 days</p>
        <p className="mt-1 max-w-xs text-xs text-muted-foreground">
          Pay dates and commitments you add appear here so you can see what&apos;s coming.
        </p>
      </div>
    );
  }

  return (
    <div>
      <div className="relative">
        <div className="grid h-36 grid-cols-30 gap-[2px]" onMouseLeave={() => setHover(null)}>
          {days.map((date) => {
            const events = byDate.get(date) ?? [];
            const inflow = events.filter((e) => e.kind === "income").reduce((s, e) => s + e.amountMinor, 0);
            const outflow = events.filter((e) => e.kind === "commitment").reduce((s, e) => s + e.amountMinor, 0);
            const { day } = dateParts(date);
            const label = events.length
              ? `${formatDayMonth(date)}: ${events.map((e) => `${e.label} ${e.kind === "income" ? "in" : "out"}`).join(", ")}`
              : formatDayMonth(date);
            return (
              <button
                key={date}
                type="button"
                aria-label={label}
                onMouseEnter={() => setHover(date)}
                onFocus={() => setHover(date)}
                onBlur={() => setHover(null)}
                className={cn(
                  "group relative flex flex-col items-center rounded-md outline-none focus-visible:ring-2 focus-visible:ring-ring",
                  hover === date && "bg-muted",
                )}
              >
                <span className="flex h-1/2 w-full items-end justify-center pb-px">
                  {inflow > 0 && (
                    <span
                      className="w-[min(70%,10px)] rounded-t-[4px] bg-income"
                      style={{ height: `${Math.max((inflow / max) * 100, 10)}%` }}
                    />
                  )}
                </span>
                <span className="flex h-1/2 w-full items-start justify-center pt-px">
                  {outflow > 0 && (
                    <span
                      className="w-[min(70%,10px)] rounded-b-[4px] bg-expense"
                      style={{ height: `${Math.max((outflow / max) * 100, 10)}%` }}
                    />
                  )}
                </span>
                {(day === 1 || date === today) && (
                  <span className="pointer-events-none absolute -bottom-5 text-[10px] whitespace-nowrap text-muted-foreground">
                    {date === today ? "Today" : formatDayMonth(date)}
                  </span>
                )}
              </button>
            );
          })}
        </div>
        <div aria-hidden className="pointer-events-none absolute inset-x-0 top-1/2 h-px bg-border" />
        {hover && hovered && (
          <div
            role="tooltip"
            className="pointer-events-none absolute z-10 w-56 rounded-lg border bg-popover p-3 text-xs shadow-float"
            style={{
              left: `clamp(0px, calc(${(daysBetween(today, hover) / 30) * 100}% - 4rem), calc(100% - 14rem))`,
              top: "-0.5rem",
              transform: "translateY(-100%)",
            }}
          >
            <p className="font-semibold">
              {weekdayName(hover)}, {formatDayMonth(hover)}{" "}
              <span className="font-normal text-muted-foreground">· {relativeDays(hover, today)}</span>
            </p>
            <ul className="mt-1.5 space-y-1">
              {hovered.map((e) => (
                <li key={e.id} className="flex justify-between gap-3">
                  <span className="truncate">{e.label}</span>
                  <Money
                    minor={e.kind === "income" ? e.amountMinor : -e.amountMinor}
                    signDisplay="always"
                    currency={currency}
                    locale={locale}
                    trim
                  />
                </li>
              ))}
            </ul>
          </div>
        )}
      </div>

      <div className="mt-8 flex flex-wrap gap-x-4 gap-y-1 text-xs text-muted-foreground" aria-hidden>
        <span className="flex items-center gap-1.5">
          <span className="size-2.5 rounded-[3px] bg-income" /> Expected in
        </span>
        <span className="flex items-center gap-1.5">
          <span className="size-2.5 rounded-[3px] bg-expense" /> Due out
        </span>
      </div>

      <table className="mt-4 w-full text-[13px]">
        <caption className="sr-only">Scheduled money in the next 30 days</caption>
        <thead className="sr-only">
          <tr>
            <th>Date</th>
            <th>Item</th>
            <th>Amount</th>
          </tr>
        </thead>
        <tbody>
          {plan.events.slice(0, 6).map((e) => (
            <tr key={e.id} className="border-b border-rule last:border-0">
              <td className="tabular w-24 py-2 text-muted-foreground">{formatDayMonth(e.date)}</td>
              <td className="py-2">
                <span className="flex items-center gap-2">
                  {e.kind === "income" ? (
                    <ArrowDownLeft className="size-3.5 text-income" aria-label="Expected in" />
                  ) : (
                    <ArrowUpRight className="size-3.5 text-expense" aria-label="Due out" />
                  )}
                  {e.label}
                </span>
              </td>
              <td className="py-2 text-right font-medium">
                <Money
                  minor={e.kind === "income" ? e.amountMinor : -e.amountMinor}
                  signDisplay="always"
                  currency={currency}
                  locale={locale}
                  trim
                />
              </td>
            </tr>
          ))}
        </tbody>
      </table>
      {plan.events.length > 6 && (
        <p className="mt-2 text-xs text-muted-foreground">And {plan.events.length - 6} more in the next 30 days.</p>
      )}
    </div>
  );
}
