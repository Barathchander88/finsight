"use client";

import { usePathname, useRouter } from "next/navigation";
import { useState } from "react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Switch } from "@/components/ui/switch";
import type { IsoDate } from "@/lib/finance/dates";
import { validateCustomRange } from "@/lib/finance/periods";
import { REPORT_TYPES, type ReportType } from "@/lib/reports/build";
import { cn } from "@/lib/utils";
import { type PeriodShortcut, reportQuery } from "@/lib/views/reports";

/**
 * Report type, period and comparison. Everything lives in the URL, so a report
 * can be reloaded, bookmarked or opened in the print view with the same state.
 */
export function ReportControls({
  type,
  shortcuts,
  active,
  period,
  range,
  compare,
  today,
}: {
  type: ReportType;
  shortcuts: PeriodShortcut[];
  active: PeriodShortcut["id"] | "custom";
  period: Record<string, string>;
  range: { start: IsoDate; end: IsoDate };
  compare: boolean;
  today: IsoDate;
}) {
  const router = useRouter();
  const pathname = usePathname();
  const [customOpen, setCustomOpen] = useState(active === "custom");
  const [from, setFrom] = useState<string>(range.start);
  const [to, setTo] = useState<string>(range.end);
  const [error, setError] = useState<string | null>(null);

  const go = (next: { type?: ReportType; period?: Record<string, string>; compare?: boolean }) =>
    router.push(
      `${pathname}?${reportQuery({ type: next.type ?? type, period: next.period ?? period, compare: next.compare ?? compare })}`,
      { scroll: false },
    );

  const applyCustom = () => {
    const result = validateCustomRange({ start: from as IsoDate, end: to as IsoDate });
    if (!result.ok) return setError(result.error);
    setError(null);
    go({ period: { period: "custom", from: result.range.start, to: result.range.end } });
  };

  return (
    <div className="flex flex-col gap-4 rounded-lg border bg-card p-4">
      <div className="flex flex-col gap-3 md:flex-row md:items-end">
        <div className="flex min-w-56 flex-col gap-1.5">
          <Label htmlFor="report-type">Report</Label>
          <Select value={type} onValueChange={(v) => go({ type: v as ReportType })}>
            <SelectTrigger id="report-type" className="w-full md:w-64">
              <SelectValue />
            </SelectTrigger>
            <SelectContent>
              {REPORT_TYPES.map((r) => (
                <SelectItem key={r.id} value={r.id}>
                  {r.label}
                </SelectItem>
              ))}
            </SelectContent>
          </Select>
        </div>
        <div className="flex items-center gap-2 md:ml-auto">
          <Switch id="report-compare" checked={compare} onCheckedChange={(v) => go({ compare: v })} />
          <Label htmlFor="report-compare" className="font-normal">
            Compare with the previous period
          </Label>
        </div>
      </div>

      <fieldset className="flex flex-col gap-2">
        <legend className="mb-1.5 text-sm font-medium">Period</legend>
        <div className="flex flex-wrap gap-1.5">
          {shortcuts.map((s) => (
            <Button
              key={s.id}
              type="button"
              size="sm"
              variant={active === s.id ? "default" : "outline"}
              aria-pressed={active === s.id}
              onClick={() => {
                setCustomOpen(false);
                go({ period: s.params });
              }}
            >
              {s.label}
            </Button>
          ))}
          <Button
            type="button"
            size="sm"
            variant={active === "custom" ? "default" : "outline"}
            aria-pressed={active === "custom"}
            aria-expanded={customOpen}
            onClick={() => setCustomOpen((o) => !o)}
          >
            Custom range
          </Button>
        </div>
        {customOpen && (
          <div className={cn("mt-1 flex flex-wrap items-end gap-3")}>
            <div className="flex flex-col gap-1.5">
              <Label htmlFor="report-from">From</Label>
              <Input id="report-from" type="date" value={from} max={today} onChange={(e) => setFrom(e.target.value)} className="w-40" />
            </div>
            <div className="flex flex-col gap-1.5">
              <Label htmlFor="report-to">To</Label>
              <Input id="report-to" type="date" value={to} onChange={(e) => setTo(e.target.value)} className="w-40" />
            </div>
            <Button type="button" size="sm" onClick={applyCustom}>
              Show this range
            </Button>
            {error && (
              <p role="alert" className="w-full text-sm text-expense">
                {error}
              </p>
            )}
          </div>
        )}
      </fieldset>
    </div>
  );
}
