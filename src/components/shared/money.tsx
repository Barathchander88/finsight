import { cn } from "@/lib/utils";
import { DEFAULT_CURRENCY, DEFAULT_LOCALE, moneyAriaLabel, moneyParts } from "@/lib/finance/money";

export interface MoneyProps {
  minor: number;
  currency?: string;
  locale?: string;
  /** Drop ".00" when there are no paise. */
  trim?: boolean;
  signDisplay?: "auto" | "always" | "never";
  /** Colour by meaning. "auto" uses expense red for negatives. */
  tone?: "default" | "auto" | "income" | "expense" | "savings" | "invest" | "muted";
  className?: string;
  /** Typeset as a display figure (serif, with a lighter currency symbol and paise). */
  display?: boolean;
}

const toneClass: Record<NonNullable<MoneyProps["tone"]>, string> = {
  default: "",
  auto: "",
  income: "text-income",
  expense: "text-expense",
  savings: "text-savings",
  invest: "text-invest",
  muted: "text-muted-foreground",
};

/**
 * Renders an exact amount from integer minor units. The visible text keeps
 * Indian grouping (₹1,23,456.78); screen readers get the amount in words.
 */
export function Money({
  minor,
  currency = DEFAULT_CURRENCY,
  locale = DEFAULT_LOCALE,
  trim = false,
  signDisplay = "auto",
  tone = "default",
  className,
  display = false,
}: MoneyProps) {
  const p = moneyParts(minor, currency, { locale, trimZeroFraction: trim, signDisplay });
  const toneCls = tone === "auto" ? (p.negative ? "text-expense" : "") : toneClass[tone];
  const symbol = <span className={cn(display && "mr-[0.06em] font-sans text-[0.62em] font-medium opacity-60")}>{p.symbol}</span>;

  return (
    <span className={cn("figure inline-flex items-baseline whitespace-nowrap", toneCls, className)}>
      {/* Screen readers hear the amount in words; the typeset figure is hidden from them. */}
      <span className="sr-only">{moneyAriaLabel(minor, currency, locale)}</span>
      <span aria-hidden="true" className="contents">
        {p.sign && <span className={cn(display && "mr-[0.04em]")}>{p.sign}</span>}
        {p.symbolFirst && symbol}
        <span>{p.integer}</span>
        {p.fraction && (
          <span className={cn(display && "text-[0.62em] opacity-60")}>
            {p.decimal}
            {p.fraction}
          </span>
        )}
        {!p.symbolFirst && <>&nbsp;{symbol}</>}
      </span>
    </span>
  );
}
