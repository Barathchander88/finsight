/**
 * In-app notifications derived from the user's own records (PRD §24).
 *
 * Pure: returns candidate notifications with a stable dedupe key, so running
 * the check again never repeats one. Users can switch each kind off; the
 * preference lives in profiles.notification_prefs as { [kind]: false }.
 */
import { type BudgetInput, budgetStatus } from "@/lib/calculations/budgets";
import type { CategoryNode } from "@/lib/calculations/categories";
import { expectedPayments, type IncomeRecordInput } from "@/lib/calculations/income";
import { goalProgress } from "@/lib/calculations/goals";
import type { GoalInput, IncomeSourceInput, LedgerEntryInput, RecurringRuleInput } from "@/lib/calculations/types";
import { type IsoDate, addDays, daysBetween, formatDate, relativeDays } from "@/lib/finance/dates";
import { formatMoney } from "@/lib/finance/money";

export const NOTIFICATION_KINDS = [
  { kind: "bill_due", label: "Bills and commitments due", description: "A few days before each scheduled payment" },
  { kind: "budget_threshold", label: "Budget alerts", description: "When a budget passes 50%, 75%, 90% or your own threshold" },
  { kind: "budget_exceeded", label: "Budget exceeded", description: "When spending goes past a budget" },
  { kind: "salary_expected", label: "Pay expected", description: "The day before pay is due" },
  { kind: "salary_delayed", label: "Late pay", description: "When expected pay hasn't been recorded two days after it was due" },
  { kind: "goal_milestone", label: "Goal milestones", description: "At 25%, 50%, 75% and when a goal is reached" },
  { kind: "goal_deadline", label: "Goal deadlines", description: "30 days before a goal's target date" },
  { kind: "import_completed", label: "Imports", description: "When a statement import finishes" },
  { kind: "unusual_spending", label: "Unusual spending", description: "A purchase far above your usual size" },
] as const;

export type NotificationKind = (typeof NOTIFICATION_KINDS)[number]["kind"];

export interface NotificationCandidate {
  kind: NotificationKind;
  dedupeKey: string;
  title: string;
  body: string;
  link: string;
}

export interface NotificationInput {
  today: IsoDate;
  currency: string;
  prefs: Record<string, unknown>;
  rules: ReadonlyArray<RecurringRuleInput & { reminderDays?: number }>;
  budgets: readonly BudgetInput[];
  categories: readonly CategoryNode[];
  entries: ReadonlyArray<LedgerEntryInput & { title?: string }>;
  incomeSources: ReadonlyArray<IncomeSourceInput & { incomeType?: string }>;
  incomeRecords: readonly IncomeRecordInput[];
  goals: ReadonlyArray<GoalInput & { status?: string }>;
}

export function isKindEnabled(prefs: Record<string, unknown>, kind: string): boolean {
  return prefs[kind] !== false;
}

const GOAL_MILESTONES = [25, 50, 75, 100] as const;

export function generateNotifications(input: NotificationInput): NotificationCandidate[] {
  const { today, currency } = input;
  const money = (minor: number) => formatMoney(minor, currency, { trimZeroFraction: true });
  const out: NotificationCandidate[] = [];

  // Bills due within each rule's reminder window.
  for (const rule of input.rules) {
    if (!rule.isActive || rule.direction !== "outflow") continue;
    const days = daysBetween(today, rule.nextDueDate);
    const window = rule.reminderDays ?? 3;
    if (days < 0 || days > window) continue;
    out.push({
      kind: "bill_due",
      dedupeKey: `bill:${rule.id}:${rule.nextDueDate}`,
      title: `${rule.title} is due ${relativeDays(rule.nextDueDate, today)}`,
      body: `${money(rule.amountMinor)} on ${formatDate(rule.nextDueDate)}. Mark it paid once the money has left your account.`,
      link: "/recurring",
    });
  }

  // Budget levels.
  for (const budget of input.budgets) {
    const s = budgetStatus(budget, input.entries, input.categories, today);
    if (!s.window || s.levelReached === null) continue;
    const level = Math.max(s.levelReached, s.thresholdReached ? budget.alertThresholdPercent : 0);
    const over = s.health === "over";
    out.push({
      kind: over ? "budget_exceeded" : "budget_threshold",
      dedupeKey: `budget:${budget.id}:${s.window.start}:${over ? "over" : level}`,
      title: over ? `${budget.name} budget is used up` : `${budget.name} budget is ${level}% used`,
      body: over
        ? `Spent ${money(s.spentMinor)} of ${money(s.availableMinor)} by ${formatDate(today)}.`
        : `Spent ${money(s.spentMinor)} of ${money(s.availableMinor)}; ${money(s.remainingMinor)} left until ${formatDate(s.window.end)}.`,
      link: "/budgets",
    });
  }

  // Pay expected tomorrow, and pay that hasn't arrived.
  for (const p of expectedPayments(input.incomeSources, input.incomeRecords, today, 1)) {
    if (p.status === "expected" && p.date === addDays(today, 1)) {
      out.push({
        kind: "salary_expected",
        dedupeKey: `pay-expected:${p.sourceId}:${p.date}`,
        title: `${p.sourceName} pay is expected tomorrow`,
        body: `${money(p.expectedMinor)} expected on ${formatDate(p.date)}. It's counted only once you record it as received.`,
        link: "/income",
      });
    }
    if ((p.status === "awaiting" || p.status === "delayed") && p.daysLate >= 2) {
      out.push({
        kind: "salary_delayed",
        dedupeKey: `pay-late:${p.sourceId}:${p.date}`,
        title: `${p.sourceName} pay hasn't been recorded`,
        body: `${money(p.expectedMinor)} was expected on ${formatDate(p.date)}, ${p.daysLate} days ago. Record it when it arrives or mark it delayed.`,
        link: "/income",
      });
    }
  }

  // Goals.
  for (const goal of input.goals) {
    if (goal.status === "archived" || goal.status === "paused") continue;
    const g = goalProgress(goal, today);
    const pct = g.progress.available ? g.progress.basisPoints / 100 : 0;
    const reached = [...GOAL_MILESTONES].reverse().find((m) => pct >= m);
    if (reached) {
      out.push({
        kind: "goal_milestone",
        dedupeKey: `goal:${goal.id}:${reached}`,
        title: reached === 100 ? `You reached your ${goal.name} goal` : `${goal.name} is ${reached}% funded`,
        body: reached === 100 ? `${money(goal.targetMinor)} saved.` : `${money(goal.currentMinor)} of ${money(goal.targetMinor)} saved.`,
        link: "/goals",
      });
    }
    if (goal.targetDate && g.status === "in-progress") {
      const days = daysBetween(today, goal.targetDate);
      if (days >= 0 && days <= 30) {
        out.push({
          kind: "goal_deadline",
          dedupeKey: `goal-deadline:${goal.id}:${goal.targetDate}`,
          title: `${goal.name} is due ${relativeDays(goal.targetDate, today)}`,
          body: `${money(g.remainingMinor)} still to save by ${formatDate(goal.targetDate)}.`,
          link: "/goals",
        });
      }
    }
  }

  // Unusual spending: a posted expense in the last 3 days at least 3× the median
  // expense of the previous 90 days and at least ₹2,000.
  const history = input.entries
    .filter(
      (e) => !e.deleted && e.status === "posted" && e.type === "expense" && e.date < addDays(today, -3) && e.date >= addDays(today, -93),
    )
    .map((e) => e.amountMinor)
    .sort((a, b) => a - b);
  if (history.length >= 10) {
    const median = history[Math.floor(history.length / 2)]!;
    for (const e of input.entries) {
      if (e.deleted || e.status !== "posted" || e.type !== "expense") continue;
      if (e.date < addDays(today, -3) || e.date > today) continue;
      if (e.amountMinor >= Math.max(median * 3, 200_000)) {
        out.push({
          kind: "unusual_spending",
          dedupeKey: `unusual:${e.id}`,
          title: `Large expense: ${money(e.amountMinor)}`,
          body: `${e.title ?? "An expense"} on ${formatDate(e.date)} is more than three times your usual expense (${money(median)}).`,
          link: `/transactions?q=${encodeURIComponent((e.title ?? "").slice(0, 60))}`,
        });
      }
    }
  }

  return out.filter((n) => isKindEnabled(input.prefs, n.kind));
}
