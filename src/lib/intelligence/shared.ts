/**
 * Shared pieces for the decision tools: safe to spend, money health, the
 * affordability check and the monthly review.
 *
 * The rules were first worked out in LifeOps and are re-implemented here on
 * FinSight's own engine: integer paise, basis points through ratio(), IsoDate,
 * and the same forecast() the Forecast page uses. Everything is computed from
 * the user's records by fixed rules. None of it is AI, and the UI says so.
 */
import { cashPlan, type ScheduledEvent } from "@/lib/calculations/cash-plan";
import { cashNow } from "@/lib/calculations/cash-flow";
import { accountBalance } from "@/lib/calculations/ledger";
import type { RecurringRuleInput } from "@/lib/calculations/types";
import { addDays, type IsoDate, startOfMonth } from "@/lib/finance/dates";
import { formatMoney } from "@/lib/finance/money";
import type { Transaction } from "@/lib/data/rows";
import { emergencyFor, type ForecastSetup, forecastSetup } from "@/lib/views/forecast";
import type { Workspace } from "@/lib/workspace/types";

/** The label every decision screen carries. */
export const COMPUTED_LABEL = "Computed from your records by fixed rules.";

/** How far ahead to look for the next pay day. */
export const NEXT_INCOME_LOOKAHEAD_DAYS = 92;

/** The safety buffer never holds back more than this share of cash (bp). */
export const BUFFER_CAP_BP = 5_000;

/** "₹1,23,456" (paise shown only when there are any). */
export function fmt(minor: number, currency: string): string {
  return formatMoney(minor, currency, { trimZeroFraction: true });
}

/** Posted, non-deleted entries. */
export function postedEntries(w: Workspace): Transaction[] {
  return w.transactions.filter((t) => !t.deleted && t.status === "posted");
}

/** Months as one decimal from basis points of a month: 27_450 → "2.7". Integer maths only. */
export function formatMonths(bp: number): string {
  const tenths = Math.round(Math.max(bp, 0) / 1_000);
  return `${Math.floor(tenths / 10)}.${tenths % 10}`;
}

// ---------------------------------------------------------------------------
// Debt payments as scheduled outflows
// ---------------------------------------------------------------------------

export interface DebtDue {
  liabilityId: string;
  name: string;
  amountMinor: number;
  nextDueDate: IsoDate;
}

/**
 * Monthly debt payments (EMI, else minimum due) with a due date, for debts
 * that still owe something. A payment is left out when a loan-payment
 * commitment for the same amount exists, because that commitment already
 * schedules it.
 */
export function debtDues(w: Workspace): DebtDue[] {
  const live = w.transactions.filter((t) => !t.deleted);
  const loanCommitments = w.rules.filter((r) => r.isActive && r.status === "active" && r.kind === "loan_payment");
  const out: DebtDue[] = [];
  for (const l of w.liabilities) {
    const obligation = l.monthlyPaymentMinor ?? l.minimumDueMinor ?? 0;
    if (!l.nextDueDate || obligation <= 0) continue;
    const card = l.linkedAccountId ? w.accounts.find((a) => a.id === l.linkedAccountId) : undefined;
    const outstanding = card ? Math.max(accountBalance(card, live).balanceMinor, 0) : l.outstandingMinor;
    if (outstanding <= 0) continue;
    const amountMinor = Math.min(obligation, outstanding);
    if (loanCommitments.some((r) => r.amountMinor === amountMinor)) continue;
    out.push({ liabilityId: l.id, name: l.name, amountMinor, nextDueDate: l.nextDueDate });
  }
  return out;
}

function debtRules(dues: readonly DebtDue[]): RecurringRuleInput[] {
  return dues.map((d) => ({
    id: `debt:${d.liabilityId}`,
    title: `${d.name} payment`,
    amountMinor: d.amountMinor,
    direction: "outflow",
    frequency: "monthly",
    nextDueDate: d.nextDueDate,
    endDate: null,
    config: {},
    isActive: true,
  }));
}

/**
 * The Forecast page's inputs plus debt payments that are not already set up
 * as commitments. The forecaster itself is unchanged: this only adds rules.
 */
export function planSetup(w: Workspace): ForecastSetup {
  const setup = forecastSetup(w);
  return { ...setup, rules: [...setup.rules, ...debtRules(debtDues(w))] };
}

/** First scheduled income on or after `from`, within the lookahead. */
export function nextIncome(setup: ForecastSetup, from: IsoDate = setup.today): ScheduledEvent | null {
  const plan = cashPlan({ start: from, end: addDays(from, NEXT_INCOME_LOOKAHEAD_DAYS - 1) }, setup.incomeSources, setup.rules);
  return plan.events.find((e) => e.kind === "income") ?? null;
}

// ---------------------------------------------------------------------------
// Safety buffer
// ---------------------------------------------------------------------------

export interface SafetyBuffer {
  /** What is held back, minor units. */
  minor: number;
  /** Average monthly spending of the last complete months (up to six). */
  monthlySpendingMinor: number;
  monthsUsed: number;
  /** Half of cash now: the most the buffer may hold back. */
  capMinor: number;
  capped: boolean;
  /** One sentence for the slip's basis. */
  note: string;
}

/**
 * One month of usual spending, from history (the Forecast page's emergency
 * fund average), held back so a normal month can still be paid. It never takes
 * more than half of the cash held, so a large month in the history cannot
 * swallow everything. No complete month of history → no buffer, said plainly.
 */
export function safetyBuffer(
  w: Workspace,
  cashMinor = cashNow(w.accounts, w.transactions, w.settings.currency, w.settings.today),
): SafetyBuffer {
  const e = emergencyFor(w);
  const capMinor = Math.max(Math.floor((cashMinor * BUFFER_CAP_BP) / 10_000), 0);
  const currency = w.settings.currency;
  if (e.monthsUsed === 0) {
    return {
      minor: 0,
      monthlySpendingMinor: 0,
      monthsUsed: 0,
      capMinor,
      capped: false,
      note: "No complete month of spending is recorded yet, so no safety buffer is held back.",
    };
  }
  const capped = e.monthlyEssentialMinor > capMinor;
  const minor = Math.min(e.monthlyEssentialMinor, capMinor);
  const months = e.monthsUsed === 1 ? "the last complete month" : `the last ${e.monthsUsed} complete months`;
  return {
    minor,
    monthlySpendingMinor: e.monthlyEssentialMinor,
    monthsUsed: e.monthsUsed,
    capMinor,
    capped,
    note: capped
      ? `Safety buffer: one month of usual spending (${fmt(e.monthlyEssentialMinor, currency)}, the average of ${months}), capped at half your cash (${fmt(capMinor, currency)}).`
      : `Safety buffer: one month of usual spending, the average of ${months}.`,
  };
}

/** First day of the month before the one containing `date`. */
export function previousMonthStart(date: IsoDate): IsoDate {
  return startOfMonth(addDays(startOfMonth(date), -1));
}
