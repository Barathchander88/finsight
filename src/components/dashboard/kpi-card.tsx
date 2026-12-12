import { ArrowDownRight, ArrowUpRight, Minus } from "lucide-react";
import { CalcSlipPopover } from "@/components/shared/calc-slip";
import { Money } from "@/components/shared/money";
import { cn } from "@/lib/utils";
import { formatBasisPoints } from "@/lib/finance/ratio";
import type { Kpi } from "@/lib/overview/build-overview";

interface KpiCardProps {
  kpi: Kpi;
  currency: string;
  locale: string;
  className?: string;
}

/**
 * A single headline figure with its comparison and its calculation slip.
 * Direction is shown with an arrow and words, never by colour alone.
 */
export function KpiCard({ kpi, currency, locale, className }: KpiCardProps) {
  const empty = kpi.value === null;

  return (
    <section
      aria-labelledby={`kpi-${kpi.key}`}
      className={cn("relative flex min-h-[8.5rem] flex-col justify-between rounded-xl border bg-card p-4 shadow-card", className)}
    >
      <div className="flex items-start justify-between gap-2">
        <h3 id={`kpi-${kpi.key}`} className="text-[13px] font-medium text-muted-foreground">
          {kpi.label}
        </h3>
        <div className="-mt-1 -mr-1.5">
          <CalcSlipPopover slip={kpi.slip} currency={currency} locale={locale} />
        </div>
      </div>

      <div className="mt-2">
        {empty ? (
          <>
            <p className="figure text-[1.65rem] leading-none text-muted-foreground/50" aria-hidden>
              —
            </p>
            <p className="mt-2 text-xs text-muted-foreground">{kpi.emptyReason}</p>
          </>
        ) : (
          <>
            <p className="text-[1.7rem] leading-none tracking-tight">
              {kpi.unit === "money" ? (
                <Money
                  minor={kpi.value!}
                  currency={currency}
                  locale={locale}
                  display
                  trim={Math.abs(kpi.value!) >= 100_000_00}
                  tone={kpi.key === "netSavings" || kpi.key === "netWorth" ? "auto" : "default"}
                />
              ) : (
                <span className="figure">{formatBasisPoints(kpi.value!, 1)}</span>
              )}
            </p>
            <Comparison kpi={kpi} />
          </>
        )}
      </div>
    </section>
  );
}

function Comparison({ kpi }: { kpi: Kpi }) {
  const label = `vs ${kpi.comparisonLabel}`;

  if (kpi.unit === "percent") {
    if (kpi.pointChange === null) return <p className="mt-2 text-xs text-muted-foreground">No figure for {kpi.comparisonLabel}</p>;
    return (
      <Delta
        direction={Math.sign(kpi.pointChange)}
        good={kpi.pointChange === 0 ? null : kpi.pointChange > 0 === kpi.upIsGood}
        text={`${formatBasisPoints(Math.abs(kpi.pointChange), 1).replace("%", "")} pts`}
        label={label}
      />
    );
  }

  if (!kpi.change) return <p className="mt-2 text-xs text-muted-foreground">No figure for {kpi.comparisonLabel}</p>;
  if (!kpi.change.available) return <p className="mt-2 text-xs text-muted-foreground">Nothing to compare in {kpi.comparisonLabel}</p>;
  const bp = kpi.change.basisPoints;
  return (
    <Delta
      direction={Math.sign(bp)}
      good={bp === 0 ? null : bp > 0 === kpi.upIsGood}
      text={formatBasisPoints(Math.abs(bp), 1)}
      label={label}
    />
  );
}

function Delta({ direction, good, text, label }: { direction: number; good: boolean | null; text: string; label: string }) {
  const Icon = direction > 0 ? ArrowUpRight : direction < 0 ? ArrowDownRight : Minus;
  const word = direction > 0 ? "Up" : direction < 0 ? "Down" : "No change";
  return (
    <p className="mt-2 flex flex-wrap items-center gap-x-1.5 text-xs text-muted-foreground">
      <span
        className={cn(
          "inline-flex items-center gap-0.5 rounded-full px-1.5 py-0.5 font-medium",
          good === null && "bg-muted text-muted-foreground",
          good === true && "bg-income-soft text-income",
          good === false && "bg-expense-soft text-expense",
        )}
      >
        <Icon className="size-3" aria-hidden />
        <span className="sr-only">{word} </span>
        {direction !== 0 && text}
      </span>
      <span>{label}</span>
    </p>
  );
}
