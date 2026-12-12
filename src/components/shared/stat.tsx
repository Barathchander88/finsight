import type { ReactNode } from "react";
import type { CalcSlip } from "@/lib/overview/build-overview";
import { cn } from "@/lib/utils";
import { CalcSlipPopover } from "./calc-slip";
import { Money } from "./money";

/**
 * A labelled figure for module headers. Money figures may carry a calculation
 * slip; every figure on screen should be explainable (PRD §1.3).
 */
export function Stat({
  label,
  minor,
  text,
  currency,
  locale,
  slip,
  hint,
  tone = "default",
  className,
}: {
  label: string;
  minor?: number | null;
  /** Non-money value (percent, count, months). */
  text?: ReactNode;
  currency: string;
  locale: string;
  slip?: CalcSlip;
  hint?: ReactNode;
  tone?: "default" | "auto" | "income" | "expense" | "savings" | "invest" | "muted";
  className?: string;
}) {
  return (
    // A ledger figure, not a boxed card: a hairline above, the label, then the figure.
    <div className={cn("flex min-w-0 flex-col border-t border-rule pt-3 pb-1", className)}>
      <div className="flex items-start justify-between gap-2">
        <p className="text-[13px] font-medium text-muted-foreground">{label}</p>
        {slip && (
          <div className="-mt-1 -mr-1.5">
            <CalcSlipPopover slip={slip} currency={currency} locale={locale} />
          </div>
        )}
      </div>
      <p className="mt-1.5 text-[1.6rem] leading-none tracking-tight sm:text-[1.75rem]">
        {minor !== undefined && minor !== null ? (
          <Money minor={minor} currency={currency} locale={locale} display trim={Math.abs(minor) >= 10_000_000} tone={tone} />
        ) : text !== undefined ? (
          <span className="figure">{text}</span>
        ) : (
          <span className="figure text-muted-foreground/50">—</span>
        )}
      </p>
      {hint && <p className="mt-2 text-xs text-muted-foreground">{hint}</p>}
    </div>
  );
}
