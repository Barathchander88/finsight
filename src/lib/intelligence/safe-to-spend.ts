/**
 * Safe to spend (rule from LifeOps, re-implemented on FinSight's engine).
 *
 *   safe to spend = cash in bank, cash and wallet accounts
 *                 − commitments and debt payments due before the next pay
 *                 − goal top-ups still due this month
 *                 − safety buffer (one month of usual spending, at most half the cash)
 *
 * The window runs from today to the day before the next scheduled pay. With no
 * pay scheduled in the next 92 days it runs to the end of this month. Pay is
 * never counted before it arrives. A negative result is shown as "Over by".
 */
import { cashPlan } from "@/lib/calculations/cash-plan";
import { goalProgress } from "@/lib/calculations/goals";
import {
  addDays,
  daysBetween,
  endOfMonth,
  formatDate,
  formatDayMonth,
  inRange,
  type IsoDate,
  maxDate,
  startOfMonth,
} from "@/lib/finance/dates";
import { sumMinor } from "@/lib/finance/money";
import { ceilDivMinor } from "@/lib/finance/ratio";
import type { CalcSlip } from "@/lib/overview/build-overview";
import type { Workspace } from "@/lib/workspace/types";
import { COMPUTED_LABEL, fmt, nextIncome, planSetup, type SafetyBuffer, safetyBuffer } from "./shared";

export interface GoalTopUp {
  goalId: string;
  name: string;
  /** Still to put in this month. */
  amountMinor: number;
  /** The month's required amount before anything was put in this month. */
  plannedMinor: number;
  /** Already put in this month. */
  putInMinor: number;
}

export interface SafeToSpend {
  /** Can be negative: then the screen says "Over by". */
  amountMinor: number;
  over: boolean;
  /** Last day of the window. */
  untilDate: IsoDate;
  nextIncome: { date: IsoDate; label: string; amountMinor: number } | null;
  /** Days in the window, today included. */
  days: number;
  /** amount ÷ days, rounded down, when the amount is positive. */
  dailyMinor: number | null;
  cashMinor: number;
  billsMinor: number;
  bills: Array<{ date: IsoDate; label: string; amountMinor: number }>;
  goalsMinor: number;
  goals: GoalTopUp[];
  buffer: SafetyBuffer;
  /** "until salary on 1 Jan" */
  caption: string;
  slip: CalcSlip;
  /** No accounts yet: nothing to calculate from. */
  empty: boolean;
}

/** This month's remaining top-up for each active goal with a deadline that is still in reach. */
export function goalTopUps(
  w: Workspace,
  today: IsoDate = w.settings.today,
): { topUps: GoalTopUp[]; skipped: { overdue: string[]; noDeadline: string[] } } {
  const monthStart = startOfMonth(today);
  const topUps: GoalTopUp[] = [];
  const overdue: string[] = [];
  const noDeadline: string[] = [];
  for (const goal of w.goals) {
    if (goal.status !== "active") continue;
    const p = goalProgress(goal, today);
    if (p.status === "overdue") overdue.push(goal.name);
    if (p.status === "no-deadline") noDeadline.push(goal.name);
    if (p.status !== "in-progress" || p.monthsLeft === null || p.monthsLeft <= 0) continue;
    const putInMinor = sumMinor(
      w.contributions.filter((c) => c.goalId === goal.id && inRange(c.date, { start: monthStart, end: today })).map((c) => c.amountMinor),
    );
    // The month's share as it stood before this month's top-ups, so money
    // already put in is not counted twice.
    const plannedMinor = ceilDivMinor(p.remainingMinor + Math.max(putInMinor, 0), p.monthsLeft);
    const amountMinor = Math.max(plannedMinor - Math.max(putInMinor, 0), 0);
    if (amountMinor > 0) topUps.push({ goalId: goal.id, name: goal.name, amountMinor, plannedMinor, putInMinor });
  }
  return { topUps, skipped: { overdue, noDeadline } };
}

export function safeToSpend(w: Workspace): SafeToSpend {
  const { today, currency } = w.settings;
  const setup = planSetup(w);
  const cashMinor = setup.startingCashMinor;
  const pay = nextIncome(setup, today);
  const untilDate = pay ? maxDate(addDays(pay.date, -1), today) : endOfMonth(today);
  const days = daysBetween(today, untilDate) + 1;

  const plan = cashPlan({ start: today, end: untilDate }, setup.incomeSources, setup.rules);
  const bills = plan.events
    .filter((e) => e.kind === "commitment")
    .map((e) => ({ date: e.date, label: e.label, amountMinor: e.amountMinor }));
  const billsMinor = sumMinor(bills.map((b) => b.amountMinor));

  const { topUps: goals, skipped } = goalTopUps(w, today);
  const goalsMinor = sumMinor(goals.map((g) => g.amountMinor));

  const buffer = safetyBuffer(w, cashMinor);
  const amountMinor = sumMinor([cashMinor, -billsMinor, -goalsMinor, -buffer.minor]);
  const over = amountMinor < 0;

  const isSalary = pay !== null && setup.salarySourceIds.includes(pay.sourceId);
  const payName = isSalary ? "salary" : `${pay?.label ?? ""} pay`;
  const caption = pay
    ? pay.date === today
      ? `for today, until ${payName} arrives`
      : `until ${payName} on ${formatDayMonth(pay.date)}`
    : `until ${formatDayMonth(untilDate)}, the end of the month`;

  const basis: string[] = [COMPUTED_LABEL];
  basis.push(
    pay
      ? `Next pay: ${pay.label}, ${fmt(pay.amountMinor, currency)} on ${formatDate(pay.date)}. It is not counted until it arrives.`
      : "No pay is scheduled in the next 92 days, so this runs to the end of the month.",
  );
  if (bills.length > 0) {
    basis.push(
      `Due before then: ${bills.map((b) => `${b.label} ${fmt(b.amountMinor, currency)} on ${formatDayMonth(b.date)}`).join("; ")}.`,
    );
  }
  if (goals.length > 0) {
    basis.push(
      `Goal top-ups this month: ${goals.map((g) => `${g.name} ${fmt(g.amountMinor, currency)}${g.putInMinor > 0 ? ` (after ${fmt(g.putInMinor, currency)} already put in)` : ""}`).join("; ")}.`,
    );
  }
  if (skipped.overdue.length) basis.push(`Overdue goals are left out until they have a new date: ${skipped.overdue.join(", ")}.`);
  if (skipped.noDeadline.length) basis.push(`Goals without a target date have no monthly amount: ${skipped.noDeadline.join(", ")}.`);
  basis.push(buffer.note);
  basis.push("Irregular income and pending entries are not counted. Card purchases count when the card bill or minimum due is scheduled.");

  const untilLabel = formatDayMonth(untilDate);
  const slip: CalcSlip = {
    title: "Safe to spend",
    formula: "Cash now − bills due before your next pay − goal top-ups due this month − safety buffer",
    lines: [
      { op: "", label: "Cash in bank, cash and wallet accounts", minor: cashMinor },
      { op: "−", label: `Bills due by ${untilLabel} (${bills.length})`, minor: billsMinor },
      { op: "−", label: `Goal top-ups this month (${goals.length})`, minor: goalsMinor },
      { op: "−", label: "Safety buffer", minor: buffer.minor },
      { op: "=", label: over ? `Over by, until ${untilLabel}` : `Safe to spend until ${untilLabel}`, minor: amountMinor },
      ...(over
        ? []
        : [
            {
              op: "" as const,
              label: `Per day for ${days} day${days === 1 ? "" : "s"} (÷ ${days}, rounded down)`,
              minor: Math.floor(amountMinor / days),
              muted: true,
            },
          ]),
    ],
    basis,
  };

  return {
    amountMinor,
    over,
    untilDate,
    nextIncome: pay ? { date: pay.date, label: pay.label, amountMinor: pay.amountMinor } : null,
    days,
    dailyMinor: over ? null : Math.floor(amountMinor / days),
    cashMinor,
    billsMinor,
    bills,
    goalsMinor,
    goals,
    buffer,
    caption,
    slip,
    empty: w.accounts.length === 0,
  };
}
