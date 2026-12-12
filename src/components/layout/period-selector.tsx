"use client";

import { CalendarDays, Check, ChevronDown } from "lucide-react";
import { usePathname, useRouter, useSearchParams } from "next/navigation";
import { useState } from "react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Popover, PopoverContent, PopoverTrigger } from "@/components/ui/popover";
import { formatDate, type IsoDate } from "@/lib/finance/dates";
import {
  PERIOD_LABELS,
  PERIOD_PRESETS,
  type PeriodPreset,
  periodFromSearchParams,
  periodToSearchParams,
  resolvePeriod,
  validateCustomRange,
} from "@/lib/finance/periods";
import { cn } from "@/lib/utils";

interface PeriodSelectorProps {
  today: IsoDate;
  defaultPeriod: PeriodPreset;
  fiscalYearStartMonth: number;
}

/** Reporting period picker. The choice lives in the URL, so it survives reloads and can be shared. */
export function PeriodSelector({ today, defaultPeriod, fiscalYearStartMonth }: PeriodSelectorProps) {
  const router = useRouter();
  const pathname = usePathname();
  const params = useSearchParams();
  const selection = periodFromSearchParams(Object.fromEntries(params.entries()), defaultPeriod);
  const resolved = resolvePeriod(selection.preset, today, { fiscalYearStartMonth, custom: selection.custom });
  const [open, setOpen] = useState(false);
  const [from, setFrom] = useState<string>(resolved.start);
  const [to, setTo] = useState<string>(resolved.end);
  const [error, setError] = useState<string | null>(null);

  const apply = (preset: PeriodPreset, custom?: { start: IsoDate; end: IsoDate }) => {
    const next = new URLSearchParams(params.toString());
    next.delete("period");
    next.delete("from");
    next.delete("to");
    for (const [key, value] of periodToSearchParams(preset, custom)) next.set(key, value);
    router.push(`${pathname}?${next.toString()}`, { scroll: false });
    setOpen(false);
  };

  const applyCustom = () => {
    const result = validateCustomRange({ start: from as IsoDate, end: to as IsoDate });
    if (!result.ok) return setError(result.error);
    setError(null);
    apply("custom", result.range);
  };

  return (
    <Popover open={open} onOpenChange={setOpen}>
      <PopoverTrigger asChild>
        <Button variant="outline" className="h-9 gap-2 bg-card px-3" aria-label={`Reporting period: ${resolved.label}`}>
          <CalendarDays className="size-4 text-muted-foreground" aria-hidden />
          <span className="hidden max-w-[11rem] truncate md:inline">{resolved.label}</span>
          <ChevronDown className="size-3.5 text-muted-foreground" aria-hidden />
        </Button>
      </PopoverTrigger>
      <PopoverContent align="end" className="w-72 p-1.5">
        <p className="px-2.5 pt-1.5 pb-1 text-xs text-muted-foreground">Reporting period</p>
        <ul role="listbox" aria-label="Reporting period">
          {PERIOD_PRESETS.filter((p) => p !== "custom").map((preset) => {
            const r = resolvePeriod(preset, today, { fiscalYearStartMonth });
            const active = selection.preset === preset;
            return (
              <li key={preset} role="option" aria-selected={active}>
                <button
                  type="button"
                  onClick={() => apply(preset)}
                  className={cn(
                    "flex w-full items-center gap-2 rounded-md px-2.5 py-2 text-left text-sm hover:bg-muted",
                    active && "bg-muted",
                  )}
                >
                  <span className="flex-1">
                    <span className="block font-medium">{PERIOD_LABELS[preset]}</span>
                    <span className="block text-xs text-muted-foreground">{r.label}</span>
                  </span>
                  {active && <Check className="size-4" aria-hidden />}
                </button>
              </li>
            );
          })}
        </ul>
        <div className="mt-1 border-t px-2.5 pt-3 pb-2">
          <p className="text-sm font-medium">Custom range</p>
          <div className="mt-2 grid grid-cols-2 gap-2">
            <div className="flex flex-col gap-1">
              <Label htmlFor="period-from" className="text-xs text-muted-foreground">
                From
              </Label>
              <Input id="period-from" type="date" value={from} onChange={(e) => setFrom(e.target.value)} className="h-9" />
            </div>
            <div className="flex flex-col gap-1">
              <Label htmlFor="period-to" className="text-xs text-muted-foreground">
                To
              </Label>
              <Input id="period-to" type="date" value={to} onChange={(e) => setTo(e.target.value)} className="h-9" />
            </div>
          </div>
          {error && (
            <p className="mt-2 text-xs text-destructive" role="alert">
              {error}
            </p>
          )}
          {selection.preset === "custom" && (
            <p className="mt-2 text-xs text-muted-foreground">
              Showing {formatDate(resolved.start)} – {formatDate(resolved.end)}
            </p>
          )}
          <Button size="sm" className="mt-3 w-full" onClick={applyCustom}>
            Apply range
          </Button>
        </div>
      </PopoverContent>
    </Popover>
  );
}
