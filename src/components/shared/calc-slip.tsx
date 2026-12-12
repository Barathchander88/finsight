"use client";

import { Calculator } from "lucide-react";
import type { ReactNode } from "react";
import { Popover, PopoverContent, PopoverTrigger } from "@/components/ui/popover";
import { cn } from "@/lib/utils";
import type { CalcSlip } from "@/lib/overview/build-overview";
import { Money } from "./money";

interface CalcSlipProps {
  slip: CalcSlip;
  currency: string;
  locale: string;
  /** Custom trigger. Defaults to a small "how is this calculated" button. */
  children?: ReactNode;
  align?: "start" | "center" | "end";
  label?: string;
  /** "inverse" for use on the dark navy panel. */
  tone?: "default" | "inverse";
}

/**
 * The signature FinSight element: a ledger slip that shows the arithmetic
 * behind a figure — every operand, the operator, the result and its basis.
 */
export function CalcSlipPopover({ slip, currency, locale, children, align = "end", label, tone = "default" }: CalcSlipProps) {
  return (
    <Popover>
      <PopoverTrigger asChild>
        {children ?? (
          <button
            type="button"
            className={cn(
              "inline-flex size-7 items-center justify-center rounded-md transition-colors focus-visible:outline-2",
              tone === "inverse"
                ? "text-primary-foreground/75 hover:bg-white/10 hover:text-primary-foreground dark:text-muted-foreground dark:hover:bg-muted dark:hover:text-foreground"
                : "text-muted-foreground hover:bg-muted hover:text-foreground",
            )}
            aria-label={label ?? `How ${slip.title.toLowerCase()} is calculated`}
          >
            <Calculator className="size-3.5" aria-hidden />
          </button>
        )}
      </PopoverTrigger>
      <PopoverContent align={align} sideOffset={6} className="w-[22rem] max-w-[calc(100vw-2rem)] p-0">
        <SlipBody slip={slip} currency={currency} locale={locale} />
      </PopoverContent>
    </Popover>
  );
}

export function SlipBody({ slip, currency, locale }: { slip: CalcSlip; currency: string; locale: string }) {
  return (
    <div className="text-sm">
      <div className="border-b border-rule px-4 pt-3.5 pb-3">
        <p className="text-xs text-muted-foreground">How this is calculated</p>
        <p className="mt-0.5 font-heading text-[15px] font-semibold">{slip.title}</p>
        <p className="mt-1.5 text-[13px] text-muted-foreground">{slip.formula}</p>
      </div>

      {slip.lines.length > 0 && (
        <div className="px-4 py-3" role="table" aria-label={`${slip.title} calculation`}>
          {slip.lines.map((line, index) => {
            const isResult = line.op === "=";
            return (
              <div key={`${line.label}-${index}`} role="row">
                {isResult && <div className="ledger-rule my-2" aria-hidden />}
                <div
                  className={cn(
                    "grid grid-cols-[1.25rem_1fr_auto] items-baseline gap-2 py-1",
                    line.muted && "text-muted-foreground",
                    isResult && "font-semibold",
                  )}
                >
                  <span role="cell" className="figure text-center text-muted-foreground" aria-label={opName(line.op)}>
                    {line.op}
                  </span>
                  <span role="cell" className="min-w-0 truncate">
                    {line.label}
                  </span>
                  <span role="cell" className={cn("figure text-right", isResult && "text-[15px]")}>
                    {line.minor !== undefined ? <Money minor={line.minor} currency={currency} locale={locale} /> : line.text}
                  </span>
                </div>
              </div>
            );
          })}
        </div>
      )}

      {slip.basis.length > 0 && (
        <ul className="space-y-1 rounded-b-lg border-t border-rule bg-muted/50 px-4 py-3 text-xs text-muted-foreground">
          {slip.basis.map((note) => (
            <li key={note} className="flex gap-2">
              <span aria-hidden className="mt-[0.45em] size-1 shrink-0 rounded-full bg-muted-foreground/50" />
              <span>{note}</span>
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}

function opName(op: string): string {
  switch (op) {
    case "+":
      return "plus";
    case "−":
      return "minus";
    case "=":
      return "equals";
    case "÷":
      return "divided by";
    case "×":
      return "times";
    default:
      return "";
  }
}
