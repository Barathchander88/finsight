"use client";

import { zodResolver } from "@hookform/resolvers/zod";
import { RotateCcw } from "lucide-react";
import { useMemo, useState } from "react";
import { useForm } from "react-hook-form";
import { TrendChart } from "@/components/charts/trend-chart";
import { Panel } from "@/components/shared/panel";
import { FormError, MoneyField, TextField } from "@/components/forms/form-kit";
import { CalcSlipPopover } from "@/components/shared/calc-slip";
import { Money } from "@/components/shared/money";
import { StatusBadge } from "@/components/shared/status-badge";
import { Button } from "@/components/ui/button";
import { SCENARIO_LABELS, type ScenarioAdjustments, type ScenarioKey, type ScenarioResult } from "@/lib/calculations/forecast";
import { addDays, type DateFormatPreference, formatDate } from "@/lib/finance/dates";
import {
  adjustmentsFromWhatIf,
  EMPTY_WHAT_IF,
  type ForecastSetup,
  forecastChartRows,
  runForecast,
  type WhatIfInput,
  whatIfSchema,
} from "@/lib/views/forecast";
import { cn } from "@/lib/utils";

const SCENARIOS: ReadonlyArray<{ key: ScenarioKey; color: number; dashed: boolean; blurb: string }> = [
  { key: "expected", color: 0, dashed: false, blurb: "Everyday spending at your recent average" },
  { key: "conservative", color: 1, dashed: true, blurb: "Spending 20% higher, salary 7 days late" },
  { key: "optimistic", color: 2, dashed: true, blurb: "Spending 10% lower, plus irregular income" },
];

/**
 * Runs the forecast in the browser from inputs the server prepared, so what-if
 * changes update instantly and never leave the device.
 */
export function ForecastExplorer({
  setup,
  horizon,
  locale,
  dateFormat,
}: {
  setup: ForecastSetup;
  horizon: number;
  locale: string;
  dateFormat: DateFormatPreference;
}) {
  const [adjustments, setAdjustments] = useState<ScenarioAdjustments | undefined>(undefined);
  const f = useMemo(() => runForecast(setup, horizon, adjustments), [setup, horizon, adjustments]);
  const rows = useMemo(() => forecastChartRows(f), [f]);
  const { currency } = setup;
  const lastDay = addDays(setup.today, horizon - 1);

  return (
    <div className="flex flex-col gap-6">
      {adjustments && (
        <div
          role="status"
          className="flex flex-wrap items-center justify-between gap-2 rounded-xl border border-warning/40 bg-warning-soft px-4 py-3 text-sm"
        >
          <span>Showing your what-if changes. Your records are unchanged.</span>
          <Button type="button" size="sm" variant="ghost" onClick={() => setAdjustments(undefined)}>
            <RotateCcw aria-hidden />
            Clear what-if
          </Button>
        </div>
      )}

      <div className="grid gap-3 md:grid-cols-3">
        {SCENARIOS.map((s) => (
          <ScenarioCard
            key={s.key}
            result={f.scenarios[s.key]}
            blurb={s.blurb}
            starting={f.startingCashMinor}
            currency={currency}
            locale={locale}
            dateFormat={dateFormat}
            horizon={horizon}
          />
        ))}
      </div>

      <Panel
        title={`Projected cash, next ${horizon} days`}
        description={`${formatDate(setup.today, dateFormat)} – ${formatDate(lastDay, dateFormat)}. Bank, cash and wallet accounts.`}
      >
        <TrendChart
          kind="line"
          title={`Projected cash balance for the next ${horizon} days`}
          summary={`Three scenarios starting from today's cash. Expected closing balance after ${horizon} days is shown in the legend.`}
          data={rows}
          xKey="day"
          xLabel="Day"
          series={SCENARIOS.map((s) => ({ key: s.key, label: SCENARIO_LABELS[s.key], color: s.color, dashed: s.dashed }))}
          legendTotals={{
            expected: f.scenarios.expected.closingMinor,
            conservative: f.scenarios.conservative.closingMinor,
            optimistic: f.scenarios.optimistic.closingMinor,
          }}
          currency={currency}
          locale={locale}
          height={280}
          zeroLine
        />
        <p className="mt-2 text-xs text-muted-foreground">Legend figures are each scenario&apos;s closing balance.</p>
      </Panel>

      <div className="grid gap-6 lg:grid-cols-5">
        <Panel title="What if…" description="Try a change and see the forecast move. Nothing is saved." className="lg:col-span-2">
          <WhatIfForm today={setup.today} lastDay={lastDay} onApply={setAdjustments} />
        </Panel>
        <Panel
          title="Scheduled in this window"
          description="Pay and commitments from their schedules (expected scenario)"
          className="lg:col-span-3"
        >
          {f.events.length === 0 ? (
            <p className="py-6 text-center text-sm text-muted-foreground">No scheduled pay or commitments in the next {horizon} days.</p>
          ) : (
            <ul className="divide-y divide-rule">
              {f.events.slice(0, 14).map((e, i) => (
                <li key={`${e.date}-${e.label}-${i}`} className="flex items-center gap-3 py-2">
                  <span className="w-16 shrink-0 text-xs text-muted-foreground">
                    {formatDate(e.date, dateFormat).replace(/\s\d{4}$/, "")}
                  </span>
                  <span className="min-w-0 flex-1 truncate text-sm">
                    {e.label}
                    {e.kind === "one-off" && (
                      <StatusBadge tone="warning" className="ml-2">
                        What-if
                      </StatusBadge>
                    )}
                  </span>
                  <Money
                    minor={e.kind === "income" ? e.amountMinor : -e.amountMinor}
                    currency={currency}
                    locale={locale}
                    signDisplay="always"
                    tone={e.kind === "income" ? "income" : "default"}
                    className="text-sm font-semibold"
                  />
                </li>
              ))}
              {f.events.length > 14 && <li className="pt-2 text-xs text-muted-foreground">And {f.events.length - 14} more.</li>}
            </ul>
          )}
        </Panel>
      </div>

      <Panel title="Assumptions" description="A forecast is a projection from your records, not a promise.">
        <ul className="list-disc space-y-1 pl-5 text-sm text-muted-foreground">
          {f.assumptions.map((a) => (
            <li key={a}>{a}</li>
          ))}
        </ul>
      </Panel>
    </div>
  );
}

function ScenarioCard({
  result: r,
  blurb,
  starting,
  currency,
  locale,
  dateFormat,
  horizon,
}: {
  result: ScenarioResult;
  blurb: string;
  starting: number;
  currency: string;
  locale: string;
  dateFormat: DateFormatPreference;
  horizon: number;
}) {
  const label = SCENARIO_LABELS[r.key];
  return (
    <section
      aria-label={`${label} scenario`}
      className={cn("flex flex-col rounded-lg border bg-card p-4", r.key === "expected" && "border-primary/40")}
    >
      <div className="flex items-start justify-between gap-2">
        <div>
          <h2 className="text-[15px] font-semibold">{label}</h2>
          <p className="text-xs text-muted-foreground">{blurb}</p>
        </div>
        <CalcSlipPopover
          currency={currency}
          locale={locale}
          slip={{
            title: `${label}: cash after ${horizon} days`,
            formula: "Cash today + expected income − scheduled payments − everyday spending",
            lines: [
              { op: "", label: "Cash today", minor: starting },
              { op: "+", label: "Expected income", minor: r.incomeMinor },
              { op: "−", label: "Scheduled payments", minor: r.scheduledOutMinor },
              { op: "−", label: "Everyday spending", minor: r.everydayMinor },
              { op: "=", label: "Projected closing cash", minor: r.closingMinor },
            ],
            basis: ["Projection from your recorded schedules and recent spending. See the assumptions below."],
          }}
        />
      </div>
      <p className="mt-3 text-[1.4rem] leading-none tracking-tight">
        <Money minor={r.closingMinor} currency={currency} locale={locale} display tone="auto" />
      </p>
      <p className="mt-1 text-xs text-muted-foreground">Projected cash on the last day</p>
      <p className="mt-3 text-sm">
        Lowest <Money minor={r.lowestMinor} currency={currency} locale={locale} tone="auto" className="font-semibold" /> on{" "}
        {formatDate(r.lowestDate, dateFormat)}
      </p>
      <div className="mt-3">
        {r.shortfallDate ? (
          <StatusBadge tone="negative">Runs short on {formatDate(r.shortfallDate, dateFormat)}</StatusBadge>
        ) : (
          <StatusBadge tone="positive">Stays above zero</StatusBadge>
        )}
      </div>
    </section>
  );
}

function WhatIfForm({
  today,
  lastDay,
  onApply,
}: {
  today: string;
  lastDay: string;
  onApply: (a: ScenarioAdjustments | undefined) => void;
}) {
  const form = useForm<WhatIfInput>({ resolver: zodResolver(whatIfSchema, undefined, { raw: true }), defaultValues: EMPTY_WHAT_IF });
  const [error, setError] = useState<string | null>(null);
  const errors = form.formState.errors;

  const submit = form.handleSubmit((values) => {
    const parsed = whatIfSchema.safeParse(values);
    if (!parsed.success) return setError("Check the highlighted fields");
    setError(null);
    onApply(adjustmentsFromWhatIf(parsed.data));
  });

  return (
    <form onSubmit={submit} noValidate className="grid gap-4 sm:grid-cols-2">
      <TextField
        label="Change in pay (%)"
        inputMode="decimal"
        placeholder="e.g. -10"
        hint="Applies to scheduled pay"
        error={errors.incomeChangePercent?.message}
        {...form.register("incomeChangePercent")}
      />
      <MoneyField
        label="Extra spending each month"
        placeholder="0"
        error={errors.extraMonthlySpending?.message}
        {...form.register("extraMonthlySpending")}
      />
      <MoneyField
        label="One-off expense"
        optional
        placeholder="e.g. 45,000"
        error={errors.oneOffAmount?.message}
        {...form.register("oneOffAmount")}
      />
      <TextField label="On" type="date" min={today} max={lastDay} error={errors.oneOffDate?.message} {...form.register("oneOffDate")} />
      <TextField
        label="What for"
        optional
        placeholder="e.g. new laptop"
        wrapperClassName="sm:col-span-2"
        error={errors.oneOffLabel?.message}
        {...form.register("oneOffLabel")}
      />
      <div className="flex flex-col gap-3 sm:col-span-2">
        <FormError message={error} />
        <div className="flex gap-2">
          <Button type="submit" size="sm">
            Update forecast
          </Button>
          <Button
            type="button"
            size="sm"
            variant="ghost"
            onClick={() => {
              form.reset(EMPTY_WHAT_IF);
              onApply(undefined);
            }}
          >
            Reset
          </Button>
        </div>
      </div>
    </form>
  );
}
