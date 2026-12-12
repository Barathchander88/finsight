import { ArrowRight, Calculator, Info, Scale, TriangleAlert } from "lucide-react";
import Link from "next/link";
import { CalcSlipPopover } from "@/components/shared/calc-slip";
import { Money } from "@/components/shared/money";
import { formatDayMonth } from "@/lib/finance/dates";
import { COMPUTED_LABEL } from "@/lib/intelligence/shared";
import type { SafeToSpend } from "@/lib/intelligence/safe-to-spend";
import { cn } from "@/lib/utils";
import { CountUpMoney } from "./count-up-money";

/** "Computed from your records by fixed rules." with the calculator mark. Never "AI". */
export function ComputedNote({ className }: { className?: string }) {
  return (
    <p className={cn("inline-flex items-center gap-1.5 text-[13px] text-muted-foreground", className)}>
      <Calculator className="size-3.5 shrink-0" aria-hidden />
      {COMPUTED_LABEL}
    </p>
  );
}

/**
 * The Overview's one bold moment: what can be spent until the next pay,
 * after bills, goal top-ups and a safety buffer. Over budget is said plainly
 * ("Over by"), with the warning colour and an icon, never a red flood.
 */
export function SafeToSpendHero({
  safe,
  currency,
  locale,
  affordHref,
}: {
  safe: SafeToSpend;
  currency: string;
  locale: string;
  affordHref: string;
}) {
  const until = formatDayMonth(safe.untilDate);
  const rows = [
    { label: "Cash in your accounts", minor: safe.cashMinor, sign: "" },
    { label: `Bills due by ${until}`, minor: safe.billsMinor, sign: "−" },
    { label: "Goal top-ups this month", minor: safe.goalsMinor, sign: "−" },
    { label: "Safety buffer", minor: safe.buffer.minor, sign: "−" },
  ];

  return (
    <section
      aria-labelledby="safe-to-spend-title"
      className="guilloche relative overflow-hidden rounded-[20px] bg-lavender-soft px-5 py-6 text-foreground sm:px-7 md:px-9 md:py-8"
    >
      <div className="grid gap-7 lg:grid-cols-[minmax(0,1fr)_minmax(17rem,22rem)] lg:items-end">
        <div className="min-w-0">
          <h2 id="safe-to-spend-title" className="text-[15px] font-semibold">
            Safe to spend
          </h2>

          {safe.over && (
            <p className="mt-3 inline-flex items-center gap-1.5 text-[15px] font-semibold text-warning">
              <TriangleAlert className="size-4.5" aria-hidden />
              Over by
            </p>
          )}
          <p className={cn("leading-none", safe.over ? "mt-1" : "mt-3")}>
            <CountUpMoney minor={Math.abs(safe.amountMinor)} currency={currency} locale={locale} className="text-[clamp(3rem,12vw,6rem)]" />
          </p>

          <p className="mt-3 flex flex-wrap items-center gap-x-1 text-[15px]">
            <span>{safe.caption}</span>
            <CalcSlipPopover slip={safe.slip} currency={currency} locale={locale} align="start">
              <button
                type="button"
                className="inline-flex size-11 items-center justify-center rounded-full text-foreground/70 transition-colors hover:bg-foreground/5 hover:text-foreground sm:size-8"
                aria-label="How safe to spend is calculated"
              >
                <Info className="size-4" aria-hidden />
              </button>
            </CalcSlipPopover>
          </p>
          <p className="mt-0.5 text-[13px] text-foreground/70">
            {safe.over ? (
              <>Bills, goal top-ups and the buffer come to more than the cash you hold. Spend only on essentials until pay arrives.</>
            ) : (
              <>
                About{" "}
                <Money minor={safe.dailyMinor ?? 0} currency={currency} locale={locale} trim className="font-medium text-foreground" /> a
                day for {safe.days} {safe.days === 1 ? "day" : "days"}.
              </>
            )}{" "}
            {COMPUTED_LABEL}
          </p>

          <div className="mt-5">
            <Link
              href={affordHref}
              className="inline-flex h-11 items-center gap-2 rounded-[10px] bg-foreground px-4 text-sm font-medium text-background transition-opacity hover:opacity-90"
            >
              <Scale className="size-4" aria-hidden />
              Can I afford it?
              <ArrowRight className="size-4" aria-hidden />
            </Link>
          </div>
        </div>

        <table className="w-full rounded-xl bg-card/80 text-[13px] shadow-[0_0_0_1px_var(--rule)]">
          <caption className="sr-only">How safe to spend is worked out</caption>
          <tbody>
            {rows.map((r) => (
              <tr key={r.label} className="border-b border-rule">
                <th scope="row" className="px-4 py-2.5 text-left font-normal text-muted-foreground">
                  {r.label}
                </th>
                <td className="px-4 py-2.5 text-right">
                  {r.sign && (
                    <span aria-hidden className="mr-1 text-muted-foreground">
                      {r.sign}
                    </span>
                  )}
                  <Money minor={r.minor} currency={currency} locale={locale} trim />
                </td>
              </tr>
            ))}
            <tr>
              <th scope="row" className="px-4 py-3 text-left font-semibold">
                {safe.over ? "Over by" : "Safe to spend"}
              </th>
              <td className="px-4 py-3 text-right font-semibold">
                <Money
                  minor={Math.abs(safe.amountMinor)}
                  currency={currency}
                  locale={locale}
                  trim
                  className={safe.over ? "text-warning" : undefined}
                />
              </td>
            </tr>
          </tbody>
        </table>
      </div>
    </section>
  );
}
