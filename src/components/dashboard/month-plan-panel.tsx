import { ArrowDownLeft, ArrowUpRight, Banknote, TriangleAlert, Wallet } from "lucide-react";
import { CalcSlipPopover } from "@/components/shared/calc-slip";
import { Money } from "@/components/shared/money";
import type { CashPlan } from "@/lib/calculations/cash-plan";
import { dateParts, formatDate, formatDayMonth, type IsoDate, monthName, relativeDays } from "@/lib/finance/dates";
import type { CalcSlip, OverviewData } from "@/lib/overview/build-overview";
import { cn } from "@/lib/utils";

/**
 * Where the month is heading: cash in accounts now, plus pay still expected,
 * minus commitments still due, gives the projected balance at month end.
 * Clearly a forecast; nothing here is counted as received or paid.
 */
export function MonthPlanPanel({
  plan,
  monthEnd,
  upcoming,
  slip,
  today,
  currency,
  locale,
  className,
}: {
  plan: CashPlan;
  monthEnd: OverviewData["monthEnd"];
  upcoming: CashPlan;
  slip: CalcSlip;
  today: IsoDate;
  currency: string;
  locale: string;
  className?: string;
}) {
  const month = monthName(dateParts(today).month);
  const nextPay = upcoming.events.find((e) => e.kind === "income");
  const short = monthEnd.projectedMinor < 0;

  const rows = [
    { icon: Wallet, label: "Cash in accounts now", minor: monthEnd.cashNowMinor, sign: "" },
    { icon: ArrowDownLeft, label: "Pay still expected", minor: plan.expectedIncomeMinor, sign: "+" },
    { icon: ArrowUpRight, label: "Commitments still due", minor: plan.scheduledOutflowMinor, sign: "−" },
  ];

  return (
    <section aria-labelledby="plan-title" className={cn("min-w-0 border-t border-rule pt-5", className)}>
      <div className="flex items-start justify-between gap-3">
        <div>
          <h2 id="plan-title" className="text-[17px] leading-snug font-semibold">
            Rest of {month}
          </h2>
          <p className="mt-0.5 text-[13px] text-muted-foreground">Forecast from your schedules</p>
        </div>
        <CalcSlipPopover slip={slip} currency={currency} locale={locale} />
      </div>

      <div className="mt-3">
        <p className="text-[13px] text-muted-foreground">Projected on {formatDate(monthEnd.date)}</p>
        <p className="mt-1 text-[2rem] leading-none tracking-[-0.02em]">
          <Money minor={monthEnd.projectedMinor} currency={currency} locale={locale} display trim />
        </p>
        {short && (
          <p className="mt-2 flex items-center gap-1.5 text-xs font-medium text-warning">
            <TriangleAlert className="size-3.5 shrink-0" aria-hidden />
            Commitments due exceed your cash and expected pay this month.
          </p>
        )}

        <table className="mt-4 w-full text-[13px]">
          <caption className="sr-only">How the projection is made</caption>
          <tbody>
            {rows.map(({ icon: Icon, label, minor, sign }) => (
              <tr key={label} className="border-b border-rule last:border-0">
                <th scope="row" className="py-2 text-left font-normal text-muted-foreground">
                  <span className="flex items-center gap-2">
                    <Icon className="size-3.5" aria-hidden />
                    {label}
                  </span>
                </th>
                <td className="tabular py-2 text-right font-semibold">
                  {sign && (
                    <span aria-hidden className="mr-1 text-muted-foreground">
                      {sign}
                    </span>
                  )}
                  <Money minor={minor} currency={currency} locale={locale} trim />
                </td>
              </tr>
            ))}
          </tbody>
        </table>

        <div className="mt-3 space-y-1.5 text-[13px]">
          {nextPay ? (
            <p className="flex flex-wrap items-center gap-x-2 gap-y-0.5">
              <Banknote className="size-4 text-income" aria-hidden />
              <span>
                Next pay: {nextPay.label}, {formatDayMonth(nextPay.date)} ({relativeDays(nextPay.date, today)})
              </span>
              <Money minor={nextPay.amountMinor} currency={currency} locale={locale} trim className="font-semibold" />
            </p>
          ) : (
            <p className="text-muted-foreground">No scheduled pay in the next 30 days.</p>
          )}
          {plan.irregularSources.length > 0 && (
            <p className="text-xs text-muted-foreground">Not projected: {plan.irregularSources.join(", ")} (no fixed schedule).</p>
          )}
        </div>
      </div>
    </section>
  );
}
