/**
 * The Forecast module's inputs, prepared once on the server from a workspace
 * as plain serialisable data, so the browser can re-run the same forecast()
 * for what-if changes without another request.
 */
import { z } from "zod";
import { cashNow, monthlySeries } from "@/lib/calculations/cash-flow";
import {
  type EmergencyCoverage,
  emergencyCoverage,
  FORECAST_HORIZONS,
  type Forecast,
  type ForecastHorizon,
  forecast,
  irregularMonthlyAverage,
  type ScenarioAdjustments,
  type SpendingBaseline,
  spendingBaseline,
} from "@/lib/calculations/forecast";
import type { IncomeSourceInput, RecurringRuleInput } from "@/lib/calculations/types";
import { type IsoDate, addDays, formatDayMonth, isIsoDate, startOfMonth } from "@/lib/finance/dates";
import { parseMoney } from "@/lib/finance/money";
import type { Workspace } from "@/lib/workspace/types";

export interface ForecastSetup {
  today: IsoDate;
  currency: string;
  startingCashMinor: number;
  incomeSources: IncomeSourceInput[];
  rules: RecurringRuleInput[];
  baseline: SpendingBaseline;
  irregularMonthlyMinor: number;
  salarySourceIds: string[];
  /** Nothing to project from: no accounts, pay or commitments. */
  empty: boolean;
}

export const DEFAULT_HORIZON: ForecastHorizon = 30;

export function horizonFromParams(params: Record<string, string | string[] | undefined>): ForecastHorizon {
  const raw = Array.isArray(params.days) ? params.days[0] : params.days;
  const n = Number(raw);
  return (FORECAST_HORIZONS as readonly number[]).includes(n) ? (n as ForecastHorizon) : DEFAULT_HORIZON;
}

export function forecastSetup(w: Workspace): ForecastSetup {
  const { today, currency } = w.settings;
  const incomeSources: IncomeSourceInput[] = w.incomeSources.map((s) => ({
    id: s.id,
    name: s.name,
    netAmountMinor: s.netAmountMinor,
    frequency: s.frequency,
    nextExpectedDate: s.nextExpectedDate,
    config: s.config,
    isActive: s.isActive,
  }));
  const rules: RecurringRuleInput[] = w.rules.map((r) => ({
    id: r.id,
    title: r.title,
    amountMinor: r.amountMinor,
    direction: r.direction,
    frequency: r.frequency,
    nextDueDate: r.nextDueDate,
    endDate: r.endDate,
    config: r.config,
    isActive: r.isActive && r.status === "active",
  }));
  const irregular = new Set(w.incomeSources.filter((s) => s.isActive && s.frequency === "irregular").map((s) => s.id));
  return {
    today,
    currency,
    startingCashMinor: cashNow(w.accounts, w.transactions, currency, today),
    incomeSources,
    rules,
    baseline: spendingBaseline(w.transactions, today),
    irregularMonthlyMinor: irregularMonthlyAverage(w.transactions, irregular, new Set(), today),
    salarySourceIds: w.incomeSources.filter((s) => s.incomeType === "salary").map((s) => s.id),
    empty: w.accounts.length === 0,
  };
}

export function runForecast(setup: ForecastSetup, horizonDays: number, adjustments?: ScenarioAdjustments): Forecast {
  return forecast({
    today: setup.today,
    horizonDays,
    startingCashMinor: setup.startingCashMinor,
    incomeSources: setup.incomeSources,
    rules: setup.rules,
    baseline: setup.baseline,
    irregularMonthlyMinor: setup.irregularMonthlyMinor,
    salarySourceIds: new Set(setup.salarySourceIds),
    adjustments,
  });
}

/** Rows for the balance chart: one per day, labelled "12 Dec". */
export function forecastChartRows(f: Forecast): Array<{ day: string; expected: number; conservative: number; optimistic: number }> {
  return f.points.map((p) => ({
    day: formatDayMonth(p.date),
    expected: p.expected,
    conservative: p.conservative,
    optimistic: p.optimistic,
  }));
}

/** Cash now against the average spending of the last six complete months. */
export function emergencyFor(w: Workspace, targetMonths = 6): EmergencyCoverage {
  const { today, currency } = w.settings;
  const lastComplete = addDays(startOfMonth(today), -1);
  const months = monthlySeries(w.transactions, lastComplete, 6).map((m) => m.expensesMinor);
  return emergencyCoverage(cashNow(w.accounts, w.transactions, currency, today), months, targetMonths);
}

// ---------------------------------------------------------------------------
// What-if inputs (validated in the browser; nothing is sent to the server)
// ---------------------------------------------------------------------------
const optionalMoney = z
  .string()
  .trim()
  .transform((value, ctx) => {
    if (value === "") return 0;
    const r = parseMoney(value, "INR", { allowNegative: false, allowZero: true });
    if (!r.ok) {
      ctx.addIssue({ code: "custom", message: r.error });
      return z.NEVER;
    }
    return r.minor;
  });

export const whatIfSchema = z
  .object({
    incomeChangePercent: z
      .string()
      .trim()
      .transform((value, ctx) => {
        if (value === "") return 0;
        if (!/^[+-]?\d{1,3}(\.\d{1,2})?$/.test(value)) {
          ctx.addIssue({ code: "custom", message: "Enter a percentage, e.g. -10 or 5" });
          return z.NEVER;
        }
        const bp = Math.round(Number(value) * 100);
        if (bp < -10_000 || bp > 10_000) {
          ctx.addIssue({ code: "custom", message: "Use a value between −100 and 100" });
          return z.NEVER;
        }
        return bp;
      }),
    extraMonthlySpending: optionalMoney,
    oneOffAmount: optionalMoney,
    oneOffDate: z.string().trim(),
    oneOffLabel: z.string().trim().max(60, "Keep it under 60 characters"),
  })
  .superRefine((v, ctx) => {
    if (v.oneOffAmount > 0 && !isIsoDate(v.oneOffDate)) {
      ctx.addIssue({ code: "custom", path: ["oneOffDate"], message: "Choose the date of the one-off expense" });
    }
  });

export type WhatIfInput = z.input<typeof whatIfSchema>;
export type WhatIf = z.output<typeof whatIfSchema>;

export const EMPTY_WHAT_IF: WhatIfInput = {
  incomeChangePercent: "",
  extraMonthlySpending: "",
  oneOffAmount: "",
  oneOffDate: "",
  oneOffLabel: "",
};

export function adjustmentsFromWhatIf(v: WhatIf): ScenarioAdjustments | undefined {
  const adjustments: ScenarioAdjustments = {};
  if (v.incomeChangePercent !== 0) adjustments.incomeChangeBp = v.incomeChangePercent;
  if (v.extraMonthlySpending > 0) adjustments.extraMonthlySpendingMinor = v.extraMonthlySpending;
  if (v.oneOffAmount > 0 && isIsoDate(v.oneOffDate)) {
    adjustments.oneOff = { date: v.oneOffDate, amountMinor: v.oneOffAmount, label: v.oneOffLabel || "expense" };
  }
  return Object.keys(adjustments).length > 0 ? adjustments : undefined;
}
