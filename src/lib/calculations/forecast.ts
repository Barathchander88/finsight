/**
 * Cash-flow forecast, scenarios and emergency-fund coverage (PRD §18.6, Phase 5).
 *
 * A forecast is a projection, never a fact. It starts from the cash held now
 * (active base-currency asset accounts), then day by day adds expected pay and
 * subtracts scheduled commitments (both from their schedules) and everyday
 * spending (the recent daily average). Every assumption is returned with the
 * result so the screen can state it.
 *
 * Scenarios (same schedules, different everyday spending and extra income):
 *   expected      everyday spending at the recent daily average
 *   conservative  everyday spending 20% higher; next salary 7 days late
 *   optimistic    everyday spending 10% lower; irregular income at its recent monthly average
 */
import { type DateRange, type IsoDate, addDays, daysBetween, formatDate, inRange } from "@/lib/finance/dates";
import { sumMinor } from "@/lib/finance/money";
import { type Ratio, ratio } from "@/lib/finance/ratio";
import { cashPlan } from "./cash-plan";
import { spendingEffect } from "./categories";
import type { IncomeSourceInput, LedgerEntryInput, RecurringRuleInput } from "./types";

export const FORECAST_HORIZONS = [7, 30, 90] as const;
export type ForecastHorizon = (typeof FORECAST_HORIZONS)[number];
export type ScenarioKey = "expected" | "conservative" | "optimistic";
export const SCENARIO_LABELS: Record<ScenarioKey, string> = {
  expected: "Expected",
  conservative: "Conservative",
  optimistic: "Optimistic",
};

export interface SpendingEntry extends LedgerEntryInput {
  /** Entries from confirmed commitments are already projected from schedules. */
  source?: string;
}

export interface SpendingBaseline {
  /** Average everyday spending per day, minor units (rounded). */
  dailyMinor: number;
  /** Days of history the average is based on. */
  days: number;
  totalMinor: number;
  window: DateRange | null;
}

/**
 * Everyday (unscheduled) spending: posted expenses minus refunds over the last
 * `lookbackDays` before today, excluding entries created from commitments.
 * Uses fewer days when the ledger is younger than the lookback.
 */
export function spendingBaseline(entries: readonly SpendingEntry[], today: IsoDate, lookbackDays = 90): SpendingBaseline {
  const end = addDays(today, -1);
  const dated = entries
    .filter((e) => !e.deleted && e.status === "posted")
    .map((e) => e.date)
    .sort();
  const earliest = dated[0];
  if (!earliest || earliest > end) return { dailyMinor: 0, days: 0, totalMinor: 0, window: null };
  const start = maxDate(addDays(end, -(lookbackDays - 1)), earliest);
  const window = { start, end };
  const days = daysBetween(start, end) + 1;
  const totalMinor = sumMinor(entries.filter((e) => e.source !== "recurring" && inRange(e.date, window)).map((e) => spendingEffect(e)));
  return { dailyMinor: Math.max(Math.round(totalMinor / days), 0), days, totalMinor, window };
}

function maxDate(a: IsoDate, b: IsoDate): IsoDate {
  return a > b ? a : b;
}

/** Average monthly income from irregular sources' linked entries over the last 6 months. */
export function irregularMonthlyAverage(
  entries: ReadonlyArray<LedgerEntryInput & { incomeSourceId?: string | null; categoryId: string | null }>,
  irregularSourceIds: ReadonlySet<string>,
  irregularCategoryIds: ReadonlySet<string>,
  today: IsoDate,
): number {
  const window = { start: addDays(today, -182), end: addDays(today, -1) };
  const total = sumMinor(
    entries
      .filter(
        (e) =>
          !e.deleted &&
          e.status === "posted" &&
          e.type === "income" &&
          inRange(e.date, window) &&
          ((e.incomeSourceId && irregularSourceIds.has(e.incomeSourceId)) || (e.categoryId && irregularCategoryIds.has(e.categoryId))),
      )
      .map((e) => e.amountMinor),
  );
  return Math.round(total / 6);
}

export interface ScenarioAdjustments {
  /** Change to scheduled income, in basis points (−5000 = 50% less). */
  incomeChangeBp?: number;
  /** Extra spending per month, minor units. */
  extraMonthlySpendingMinor?: number;
  /** A one-off purchase. */
  oneOff?: { date: IsoDate; amountMinor: number; label: string } | null;
}

export interface ForecastInput {
  today: IsoDate;
  horizonDays: number;
  startingCashMinor: number;
  incomeSources: readonly IncomeSourceInput[];
  rules: readonly RecurringRuleInput[];
  baseline: SpendingBaseline;
  irregularMonthlyMinor: number;
  /** Ids of sources whose income is salary (for the conservative delay). */
  salarySourceIds: ReadonlySet<string>;
  adjustments?: ScenarioAdjustments;
}

export interface ForecastPoint {
  date: IsoDate;
  expected: number;
  conservative: number;
  optimistic: number;
}

export interface ScenarioResult {
  key: ScenarioKey;
  closingMinor: number;
  lowestMinor: number;
  lowestDate: IsoDate;
  /** First day the projected balance goes below zero, if any. */
  shortfallDate: IsoDate | null;
  incomeMinor: number;
  scheduledOutMinor: number;
  everydayMinor: number;
}

export interface Forecast {
  window: DateRange;
  startingCashMinor: number;
  points: ForecastPoint[];
  scenarios: Record<ScenarioKey, ScenarioResult>;
  assumptions: string[];
  /** Scheduled events in the window (expected scenario). */
  events: Array<{ date: IsoDate; label: string; amountMinor: number; kind: "income" | "commitment" | "one-off" }>;
}

const SPEND_FACTOR_BP: Record<ScenarioKey, number> = { expected: 10_000, conservative: 12_000, optimistic: 9_000 };
const SALARY_DELAY_DAYS = 7;

function scaleBp(amount: number, bp: number): number {
  // Half-up rounding to the paisa; amounts are far below 2^53 / 20000.
  return Math.round((amount * bp) / 10_000);
}

export function forecast(input: ForecastInput): Forecast {
  const { today, horizonDays, adjustments = {} } = input;
  const window = { start: today, end: addDays(today, horizonDays - 1) };
  const plan = cashPlan(window, input.incomeSources, input.rules);
  const incomeFactorBp = 10_000 + (adjustments.incomeChangeBp ?? 0);
  const extraDaily = adjustments.extraMonthlySpendingMinor ? Math.round((adjustments.extraMonthlySpendingMinor * 12) / 365) : 0;

  const scenarios = (["expected", "conservative", "optimistic"] as const).map((key) => {
    // Daily flows for this scenario.
    const flows = new Map<IsoDate, number>();
    const add = (date: IsoDate, amount: number) => {
      if (date > window.end) return;
      flows.set(date, (flows.get(date) ?? 0) + amount);
    };
    let incomeMinor = 0;
    let scheduledOutMinor = 0;
    for (const e of plan.events) {
      if (e.kind === "income") {
        const amount = scaleBp(e.amountMinor, incomeFactorBp);
        const delayed = key === "conservative" && input.salarySourceIds.has(e.sourceId) ? addDays(e.date, SALARY_DELAY_DAYS) : e.date;
        if (delayed <= window.end) incomeMinor += amount;
        add(delayed, amount);
      } else {
        scheduledOutMinor += e.amountMinor;
        add(e.date, -e.amountMinor);
      }
    }
    if (adjustments.oneOff && inRange(adjustments.oneOff.date, window)) {
      scheduledOutMinor += adjustments.oneOff.amountMinor;
      add(adjustments.oneOff.date, -adjustments.oneOff.amountMinor);
    }
    const dailySpend = scaleBp(input.baseline.dailyMinor, SPEND_FACTOR_BP[key]) + extraDaily;
    const dailyIrregular = key === "optimistic" ? Math.round((input.irregularMonthlyMinor * 12) / 365) : 0;

    let balance = input.startingCashMinor;
    let lowest = balance;
    let lowestDate = today;
    let shortfall: IsoDate | null = null;
    const series: number[] = [];
    for (let i = 0; i < horizonDays; i += 1) {
      const date = addDays(today, i);
      balance += (flows.get(date) ?? 0) - dailySpend + dailyIrregular;
      series.push(balance);
      if (balance < lowest) {
        lowest = balance;
        lowestDate = date;
      }
      if (balance < 0 && shortfall === null) shortfall = date;
    }
    return {
      key,
      series,
      result: {
        key,
        closingMinor: balance,
        lowestMinor: lowest,
        lowestDate,
        shortfallDate: shortfall,
        incomeMinor: incomeMinor + dailyIrregular * horizonDays,
        scheduledOutMinor,
        everydayMinor: dailySpend * horizonDays,
      } satisfies ScenarioResult,
    };
  });

  const [exp, con, opt] = scenarios as [(typeof scenarios)[0], (typeof scenarios)[0], (typeof scenarios)[0]];
  const points: ForecastPoint[] = exp.series.map((value, i) => ({
    date: addDays(today, i),
    expected: value,
    conservative: con.series[i] ?? value,
    optimistic: opt.series[i] ?? value,
  }));

  const assumptions = [
    `Starts from cash held today in your bank, cash and wallet accounts.`,
    input.baseline.days > 0
      ? `Everyday spending is the average of the last ${input.baseline.days} days (${formatDate(input.baseline.window!.start)} – ${formatDate(input.baseline.window!.end)}), leaving out payments made through your commitments.`
      : "No spending history yet, so everyday spending is assumed to be zero.",
    "Pay and commitments follow their schedules. Paused or cancelled commitments are left out.",
    "Conservative: everyday spending 20% higher and salary arriving 7 days late. Optimistic: everyday spending 10% lower plus your recent average irregular income.",
    "Credit-card balances are not deducted unless the card bill is set up as a commitment.",
  ];
  if (plan.irregularSources.length > 0) {
    assumptions.push(`Irregular income (${plan.irregularSources.join(", ")}) is only counted in the optimistic scenario.`);
  }
  if (adjustments.incomeChangeBp) assumptions.push(`Scenario: scheduled income changed by ${adjustments.incomeChangeBp / 100}%.`);
  if (adjustments.extraMonthlySpendingMinor) assumptions.push("Scenario: extra monthly spending spread evenly across the days.");
  if (adjustments.oneOff) assumptions.push(`Scenario: one-off ${adjustments.oneOff.label} on ${formatDate(adjustments.oneOff.date)}.`);

  const events: Forecast["events"] = plan.events.map((e) => ({
    date: e.date,
    label: e.label,
    amountMinor: e.kind === "income" ? scaleBp(e.amountMinor, incomeFactorBp) : e.amountMinor,
    kind: e.kind,
  }));
  if (adjustments.oneOff && inRange(adjustments.oneOff.date, window)) {
    events.push({
      date: adjustments.oneOff.date,
      label: adjustments.oneOff.label,
      amountMinor: adjustments.oneOff.amountMinor,
      kind: "one-off",
    });
    events.sort((a, b) => (a.date < b.date ? -1 : a.date > b.date ? 1 : 0));
  }

  return {
    window,
    startingCashMinor: input.startingCashMinor,
    points,
    scenarios: { expected: exp.result, conservative: con.result, optimistic: opt.result },
    assumptions,
    events,
  };
}

export interface EmergencyCoverage {
  liquidMinor: number;
  /** Average monthly spending over the last complete months. */
  monthlyEssentialMinor: number;
  monthsUsed: number;
  /** Months of spending the cash would cover, in basis points of a month (e.g. 31500 = 3.15 months). */
  coverage: Ratio;
  targetMonths: number;
  targetMinor: number;
  gapMinor: number;
}

/**
 * Emergency-fund coverage = liquid cash ÷ average monthly spending.
 * Spending is posted expenses minus refunds over the last `months` complete
 * calendar months that have any data.
 */
export function emergencyCoverage(liquidMinor: number, monthlyExpenses: readonly number[], targetMonths = 6): EmergencyCoverage {
  const used = monthlyExpenses.filter((v) => v > 0);
  const monthlyEssentialMinor = used.length ? Math.round(sumMinor(used) / used.length) : 0;
  const targetMinor = monthlyEssentialMinor * targetMonths;
  return {
    liquidMinor,
    monthlyEssentialMinor,
    monthsUsed: used.length,
    coverage: ratio(liquidMinor, monthlyEssentialMinor),
    targetMonths,
    targetMinor,
    gapMinor: Math.max(targetMinor - liquidMinor, 0),
  };
}
