/**
 * "Can I afford it?" (decision rules from LifeOps, rebuilt on FinSight's
 * forecast: there is no second forecaster here).
 *
 * The purchase is added to the Forecast page's projection as a one-off on the
 * chosen date. We then look at the lowest expected balance from that date to
 * 30 days after it:
 *
 *   Yes        the lowest point stays at or above the safety buffer
 *   Wait       it would on a later pay day within 60 days of today (the safer date)
 *   Not now    no date in the next 60 days works
 *
 * Because the one-off lowers every later day by the same amount, the most that
 * fits on the chosen date is (lowest balance without it − buffer).
 */
import { z } from "zod";
import { budgetStatus } from "@/lib/calculations/budgets";
import { monthlySeries } from "@/lib/calculations/cash-flow";
import { descendantsOf } from "@/lib/calculations/categories";
import type { Forecast } from "@/lib/calculations/forecast";
import { addDays, daysBetween, formatDate, formatDayMonth, inRange, isIsoDate, type IsoDate, startOfMonth } from "@/lib/finance/dates";
import { parseMoney, sumMinor } from "@/lib/finance/money";
import { ceilDivMinor, ratio } from "@/lib/finance/ratio";
import type { CalcSlip } from "@/lib/overview/build-overview";
import { runForecast } from "@/lib/views/forecast";
import type { Workspace } from "@/lib/workspace/types";
import { goalTopUps } from "./safe-to-spend";
import { COMPUTED_LABEL, fmt, planSetup, postedEntries, type SafetyBuffer, safetyBuffer } from "./shared";

/** Latest purchase date that can be checked, and how far ahead a safer date is looked for. */
export const AFFORD_HORIZON_DAYS = 60;
/** Days after the purchase whose lowest balance decides the verdict. */
export const AFTER_PURCHASE_DAYS = 30;
/** Longest savings plan offered, in months. */
export const MAX_PLAN_MONTHS = 36;
export const MAX_LABEL_LENGTH = 60;
/** ₹100 crore in paise: keeps every projected balance a safe integer. */
export const MAX_AFFORD_MINOR = 100_000_000_000;

// ---------------------------------------------------------------------------
// Input (the same schema checks the form in the browser and the URL on the server)
// ---------------------------------------------------------------------------

export function affordFormSchema(today: IsoDate) {
  const last = addDays(today, AFFORD_HORIZON_DAYS);
  return z.object({
    amount: z
      .string()
      .trim()
      .transform((value, ctx) => {
        if (value === "") {
          ctx.addIssue({ code: "custom", message: "Enter the amount" });
          return z.NEVER;
        }
        const r = parseMoney(value, "INR", { allowNegative: false, allowZero: false });
        if (!r.ok) {
          ctx.addIssue({ code: "custom", message: r.error });
          return z.NEVER;
        }
        if (r.minor > MAX_AFFORD_MINOR) {
          ctx.addIssue({ code: "custom", message: "Enter an amount up to ₹100 crore" });
          return z.NEVER;
        }
        return r.minor;
      }),
    date: z
      .string()
      .trim()
      .transform((value, ctx) => {
        if (value === "") return today;
        if (!isIsoDate(value)) {
          ctx.addIssue({ code: "custom", message: "Choose a date" });
          return z.NEVER;
        }
        if (value < today) {
          ctx.addIssue({ code: "custom", message: "Choose today or a later date" });
          return z.NEVER;
        }
        if (value > last) {
          ctx.addIssue({ code: "custom", message: `Choose a date by ${formatDate(last)} (within ${AFFORD_HORIZON_DAYS} days)` });
          return z.NEVER;
        }
        return value;
      }),
    label: z.string().trim().max(MAX_LABEL_LENGTH, `Keep it under ${MAX_LABEL_LENGTH} characters`),
    category: z.string().trim().max(64),
  });
}

export type AffordFormInput = z.input<ReturnType<typeof affordFormSchema>>;
export type AffordForm = z.output<ReturnType<typeof affordFormSchema>>;

export const EMPTY_AFFORD_FORM: AffordFormInput = { amount: "", date: "", label: "", category: "" };

export interface AffordQuery {
  /** The values to show back in the form. */
  values: AffordFormInput;
  /** Valid input, or null when nothing was asked or the input is invalid. */
  input: AffordInput | null;
  errors: Partial<Record<keyof AffordFormInput, string>>;
}

function first(value: string | string[] | undefined): string {
  return (Array.isArray(value) ? value[0] : value) ?? "";
}

/** Reads ?amount=&date=&label=&category= and validates it again on the server. */
export function affordQueryFromParams(params: Record<string, string | string[] | undefined>, w: Workspace): AffordQuery {
  const values: AffordFormInput = {
    amount: first(params.amount).slice(0, 32),
    date: first(params.date).slice(0, 10),
    label: first(params.label).slice(0, 200),
    category: first(params.category).slice(0, 64),
  };
  if (values.amount.trim() === "") return { values, input: null, errors: {} };
  const parsed = affordFormSchema(w.settings.today).safeParse(values);
  const errors: AffordQuery["errors"] = {};
  if (!parsed.success) {
    for (const issue of parsed.error.issues) {
      const key = issue.path[0] as keyof AffordFormInput | undefined;
      if (key && !errors[key]) errors[key] = issue.message;
    }
    return { values, input: null, errors };
  }
  const categoryId = parsed.data.category || null;
  if (categoryId && !w.categories.some((c) => c.id === categoryId && c.type === "expense" && !c.isArchived)) {
    return { values, input: null, errors: { category: "Choose a category from the list" } };
  }
  return {
    values,
    input: { amountMinor: parsed.data.amount, date: parsed.data.date as IsoDate, label: parsed.data.label, categoryId },
    errors,
  };
}

// ---------------------------------------------------------------------------
// The check
// ---------------------------------------------------------------------------

export interface AffordInput {
  amountMinor: number;
  date: IsoDate;
  label: string;
  categoryId: string | null;
}

export type AffordVerdict = "yes" | "wait" | "no";

export interface BudgetImpact {
  budgetId: string;
  name: string;
  spentMinor: number;
  afterMinor: number;
  availableMinor: number;
  /** after ÷ available, in bp. */
  utilisationBp: number | null;
  over: boolean;
}

export interface LowPoint {
  minor: number;
  date: IsoDate;
}

export interface Affordability {
  verdict: AffordVerdict;
  headline: string;
  input: AffordInput;
  label: string;
  categoryName: string | null;
  buffer: SafetyBuffer;
  /** This month's goal top-ups, set aside from cash before the check. */
  goalsMinor: number;
  /** Last day of the 30 days after the purchase. */
  windowEnd: IsoDate;
  before: LowPoint;
  after: LowPoint;
  /** Lowest balance minus the buffer, without and with the purchase. */
  headroomBeforeMinor: number;
  headroomAfterMinor: number;
  /** The most that fits on the chosen date without going under the buffer. */
  maxOnDateMinor: number;
  saferDate: IsoDate | null;
  /** "after Acme Technologies pay" */
  saferReason: string | null;
  actions: string[];
  budgets: BudgetImpact[];
  /** Scheduled money in and out from today to the end of the window, with the purchase. */
  events: Forecast["events"];
  assumptions: string[];
  slip: CalcSlip;
  /** No accounts: the answer rests on nothing. */
  empty: boolean;
}

function lowestFrom(f: Forecast, from: IsoDate): LowPoint {
  let low: LowPoint | null = null;
  for (const p of f.points) {
    if (p.date < from) continue;
    if (!low || p.expected < low.minor) low = { minor: p.expected, date: p.date };
  }
  return low ?? { minor: f.startingCashMinor, date: from };
}

/** Average monthly amount kept over the last three complete months with records; null without any. */
export function recentMonthlySurplus(w: Workspace): number | null {
  const lastComplete = addDays(startOfMonth(w.settings.today), -1);
  const months = monthlySeries(postedEntries(w), lastComplete, 3).filter((m) => m.incomeMinor > 0 || m.expensesMinor !== 0);
  if (months.length === 0) return null;
  return Math.round(sumMinor(months.map((m) => m.netMinor)) / months.length);
}

export function checkAffordability(w: Workspace, input: AffordInput): Affordability {
  const { today, currency } = w.settings;
  const plan = planSetup(w);
  const buffer = safetyBuffer(w, plan.startingCashMinor);
  // This month's goal top-ups are set aside first, exactly as in Safe to spend.
  const { topUps } = goalTopUps(w, today);
  const goalsMinor = sumMinor(topUps.map((g) => g.amountMinor));
  const setup = { ...plan, startingCashMinor: plan.startingCashMinor - goalsMinor };
  const label = input.label.trim() || "this purchase";
  const money = (m: number) => fmt(m, currency);

  const evaluate = (date: IsoDate) => {
    const horizon = daysBetween(today, date) + 1 + AFTER_PURCHASE_DAYS;
    const base = runForecast(setup, horizon);
    const withIt = runForecast(setup, horizon, { oneOff: { date, amountMinor: input.amountMinor, label } });
    return { base, withIt, before: lowestFrom(base, date), after: lowestFrom(withIt, date) };
  };

  const chosen = evaluate(input.date);
  const { before, after } = chosen;
  const headroomBeforeMinor = before.minor - buffer.minor;
  const headroomAfterMinor = after.minor - buffer.minor;
  const maxOnDateMinor = Math.max(headroomBeforeMinor, 0);

  let saferDate: IsoDate | null = null;
  let saferReason: string | null = null;
  if (headroomAfterMinor < 0) {
    // Candidate dates: each scheduled pay day after the chosen date, within 60 days.
    const ahead = runForecast(setup, AFFORD_HORIZON_DAYS + 1);
    const seen = new Set<string>();
    for (const e of ahead.events) {
      if (e.kind !== "income" || e.date <= input.date || seen.has(e.date)) continue;
      seen.add(e.date);
      if (evaluate(e.date).after.minor >= buffer.minor) {
        saferDate = e.date;
        saferReason = `after ${e.label} pay`;
        break;
      }
    }
  }
  const verdict: AffordVerdict = headroomAfterMinor >= 0 ? "yes" : saferDate ? "wait" : "no";

  // Follow-up actions.
  const actions: string[] = [];
  const on = input.date === today ? "today" : `on ${formatDayMonth(input.date)}`;
  if (verdict === "yes") {
    actions.push(
      `Buying ${on} leaves ${money(headroomAfterMinor)} above your safety buffer at the lowest point (${formatDayMonth(after.date)}).`,
    );
  } else {
    const shortfall = buffer.minor - after.minor;
    actions.push(
      after.minor < 0
        ? `Buying ${on} would take your balance to ${money(after.minor)} on ${formatDayMonth(after.date)}, ${money(shortfall)} short of your buffer.`
        : `Buying ${on} would leave ${money(after.minor)} on ${formatDayMonth(after.date)}, ${money(shortfall)} below your safety buffer.`,
    );
    if (saferDate) actions.push(`Pay on ${formatDayMonth(saferDate)}, ${saferReason}.`);
    if (maxOnDateMinor > 0) actions.push(`Up to ${money(maxOnDateMinor)} fits ${on} without touching your buffer.`);
    if (verdict === "no") {
      const surplus = recentMonthlySurplus(w);
      if (surplus !== null && surplus > 0) {
        const months = ceilDivMinor(shortfall, surplus);
        actions.push(
          months <= MAX_PLAN_MONTHS
            ? `Save ${money(ceilDivMinor(shortfall, months))} a month for ${months} month${months === 1 ? "" : "s"}, then check again.`
            : `At your recent saving of ${money(surplus)} a month, this would take more than ${MAX_PLAN_MONTHS / 12} years to cover.`,
        );
      } else {
        actions.push(
          `Save ${money(ceilDivMinor(shortfall, 12))} a month for 12 months. ${
            surplus === null
              ? "There is no complete month of records yet to plan from."
              : "Your recent months left nothing over, so this means spending less."
          }`,
        );
      }
    }
  }

  // Budget check (budgets are plans, so they inform but never change the verdict).
  const live = postedEntries(w);
  const budgets: BudgetImpact[] = [];
  if (input.categoryId) {
    for (const b of w.budgets) {
      const inScope = b.categoryId === null || descendantsOf(b.categoryId, w.categories).has(input.categoryId);
      if (!inScope) continue;
      const s = budgetStatus(b, live, w.categories, input.date);
      if (!s.window || !inRange(input.date, s.window)) continue;
      const afterMinor = s.spentMinor + input.amountMinor;
      const u = ratio(afterMinor, s.availableMinor);
      budgets.push({
        budgetId: b.id,
        name: b.name,
        spentMinor: s.spentMinor,
        afterMinor,
        availableMinor: s.availableMinor,
        utilisationBp: u.available ? u.basisPoints : null,
        over: afterMinor > s.availableMinor,
      });
    }
  }

  const headline = verdict === "yes" ? `Yes, ${label} fits` : verdict === "wait" ? `Wait until ${formatDayMonth(saferDate!)}` : "Not now";
  const windowEnd = addDays(input.date, AFTER_PURCHASE_DAYS);
  const categoryName = input.categoryId ? (w.categories.find((c) => c.id === input.categoryId)?.name ?? null) : null;

  const slip: CalcSlip = {
    title: "Can I afford it?",
    formula: `Lowest expected balance from the purchase date to 30 days after, with the purchase, against your safety buffer.`,
    lines: [
      { op: "", label: `Lowest balance ${formatDayMonth(input.date)}–${formatDayMonth(windowEnd)}, without it`, minor: before.minor },
      { op: "−", label: `${label} on ${formatDayMonth(input.date)}`, minor: input.amountMinor },
      { op: "=", label: `Lowest balance with it (${formatDayMonth(after.date)})`, minor: after.minor },
      { op: "−", label: "Safety buffer", minor: buffer.minor },
      { op: "=", label: headroomAfterMinor >= 0 ? "Room above the buffer" : "Below the buffer by", minor: headroomAfterMinor },
    ],
    basis: [
      "Yes when the lowest point stays at or above the buffer. Wait when it would on a later pay day within 60 days. Otherwise Not now.",
      buffer.note,
      goalsMinor > 0
        ? `Goal top-ups still due this month (${fmt(goalsMinor, currency)}) are set aside from cash first, as in Safe to spend.`
        : "No goal top-ups are due this month.",
      "Uses the Forecast page's expected scenario: scheduled pay and commitments, plus your recent everyday spending each day.",
      "Debt payments (EMI, else minimum due) are included when they are not already a commitment.",
      COMPUTED_LABEL,
    ],
  };

  const visible = { start: today, end: windowEnd };
  return {
    verdict,
    headline,
    input,
    label,
    categoryName,
    buffer,
    goalsMinor,
    windowEnd,
    before,
    after,
    headroomBeforeMinor,
    headroomAfterMinor,
    maxOnDateMinor,
    saferDate,
    saferReason,
    actions,
    budgets,
    events: chosen.withIt.events.filter((e) => inRange(e.date, visible)),
    assumptions: chosen.withIt.assumptions,
    slip,
    empty: w.accounts.length === 0,
  };
}
