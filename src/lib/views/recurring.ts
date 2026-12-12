/**
 * Bills & recurring: what is due, what is late and what each commitment costs
 * per month. Scheduled payments are expectations; nothing is counted as paid
 * until the user confirms it (PRD §27 rule 6).
 */
import type { Occurrence, RecurringRule, Transaction } from "@/lib/data/rows";
import { type DateRange, type IsoDate, addDays, daysBetween, endOfMonth, inRange, startOfMonth } from "@/lib/finance/dates";
import { sumMinor } from "@/lib/finance/money";
import { detectRecurringPatterns, type RecurringSuggestion } from "@/lib/insights/recurring-patterns";
import { describeSchedule, occurrencesInRange, recurrenceSchedule, ScheduleError, type Schedule } from "@/lib/finance/schedules";
import type { Workspace } from "@/lib/workspace/types";

export type DueStatus = "overdue" | "due-soon" | "scheduled";

export interface DuePayment {
  rule: RecurringRule;
  date: IsoDate;
  amountMinor: number;
  status: DueStatus;
  /** Negative when overdue. */
  daysUntil: number;
  /** Only the earliest open date of a rule can be paid or skipped: the schedule moves on from it. */
  actionable: boolean;
}

export interface RuleRow {
  rule: RecurringRule;
  schedule: string;
  monthlyMinor: number;
  lastPaid: { date: IsoDate; amountMinor: number } | null;
}

export interface PatternPanel {
  suggestions: RecurringSuggestion[];
  /** Whether there is any history to look through (drives the empty message). */
  hasHistory: boolean;
  /** Scopes dismissed suggestions to this user in the browser. */
  userKey: string;
}

/** Repeating payments found in the transactions that aren't recorded yet (fixed rules, not AI). */
export function patternPanel(w: Workspace): PatternPanel {
  return {
    suggestions: detectRecurringPatterns(w.transactions, w.rules, w.incomeSources, w.settings.today, { currency: w.settings.currency }),
    hasHistory: w.transactions.some((t) => !t.deleted && (t.type === "income" || t.type === "expense")),
    userKey: w.user.email ?? w.user.name ?? w.mode,
  };
}

export interface RecurringView {
  today: IsoDate;
  month: DateRange;
  due: DuePayment[];
  overdue: DuePayment[];
  /** Monthly equivalent of every active outgoing commitment. */
  monthlyTotalMinor: number;
  monthlyLines: Array<{ label: string; minor: number }>;
  /** Confirmed this calendar month. */
  paidThisMonthMinor: number;
  /** Still scheduled this calendar month (including overdue). */
  leftThisMonthMinor: number;
  rules: RuleRow[];
  /** Confirmed or skipped occurrences, newest first. */
  history: Array<{ occurrence: Occurrence; title: string; paidMinor: number | null }>;
}

function scheduleOf(rule: RecurringRule): Schedule | null {
  try {
    return recurrenceSchedule(rule.frequency, rule.nextDueDate, rule.config);
  } catch (error) {
    if (error instanceof ScheduleError) return null;
    throw error;
  }
}

/**
 * Monthly equivalent of a commitment, rounded to the paisa: monthly ×1,
 * quarterly ÷3, yearly ÷12, every n days × 365 ÷ (12 n), twice a month ×2.
 */
export function monthlyEquivalentMinor(rule: RecurringRule): number {
  const s = scheduleOf(rule);
  if (!s) return 0;
  switch (s.kind) {
    case "months":
      return Math.round(rule.amountMinor / s.every);
    case "days":
      return Math.round((rule.amountMinor * 365) / (12 * s.every));
    case "semi-monthly":
      return rule.amountMinor * 2;
    case "irregular":
      return 0;
  }
}

/** Open (unconfirmed, unskipped) scheduled dates for active rules up to `today + horizonDays`. */
export function duePayments(
  rules: readonly RecurringRule[],
  occurrences: readonly Occurrence[],
  today: IsoDate,
  horizonDays = 45,
): DuePayment[] {
  const settled = new Set(occurrences.filter((o) => o.status !== "scheduled").map((o) => `${o.ruleId}:${o.date}`));
  const out: DuePayment[] = [];
  for (const rule of rules) {
    if (rule.status !== "active" || rule.transactionType === "transfer") continue;
    const s = scheduleOf(rule);
    if (!s) continue;
    const end = addDays(today, horizonDays);
    if (rule.nextDueDate > end) continue;
    const dates = occurrencesInRange(s, { start: rule.nextDueDate, end }, { notBefore: rule.nextDueDate, notAfter: rule.endDate });
    let first = true;
    for (const date of dates) {
      if (settled.has(`${rule.id}:${date}`)) continue;
      const daysUntil = daysBetween(today, date);
      out.push({
        rule,
        date,
        amountMinor: rule.amountMinor,
        status: daysUntil < 0 ? "overdue" : daysUntil <= rule.reminderDays ? "due-soon" : "scheduled",
        daysUntil,
        actionable: first,
      });
      first = false;
    }
  }
  return out.sort((a, b) => (a.date === b.date ? a.rule.title.localeCompare(b.rule.title) : a.date < b.date ? -1 : 1));
}

export function recurringView(w: Workspace): RecurringView {
  const today = w.settings.today;
  const month = { start: startOfMonth(today), end: endOfMonth(today) };
  const due = duePayments(w.rules, w.occurrences, today);
  const txById = new Map<string, Transaction>(w.transactions.map((t) => [t.id, t]));
  const titleById = new Map(w.rules.map((r) => [r.id, r.title]));

  const confirmed = w.occurrences.filter((o) => o.status === "confirmed");
  const paidAmount = (o: Occurrence) => {
    const tx = o.transactionId ? txById.get(o.transactionId) : undefined;
    return tx && !tx.deleted ? tx.amountMinor : null;
  };
  const outgoing = (ruleId: string) => w.rules.find((r) => r.id === ruleId)?.transactionType !== "income";

  const active = w.rules.filter((r) => r.status === "active" && r.transactionType === "expense");
  const monthlyLines = active.map((r) => ({ label: r.title, minor: monthlyEquivalentMinor(r) })).sort((a, b) => b.minor - a.minor);

  const lastPaid = new Map<string, { date: IsoDate; amountMinor: number }>();
  for (const o of confirmed) {
    const amount = paidAmount(o);
    const prev = lastPaid.get(o.ruleId);
    if (amount !== null && (!prev || o.date > prev.date)) lastPaid.set(o.ruleId, { date: o.date, amountMinor: amount });
  }

  const order = { active: 0, paused: 1, cancelled: 2 } as const;
  return {
    today,
    month,
    due,
    overdue: due.filter((d) => d.status === "overdue"),
    monthlyTotalMinor: sumMinor(monthlyLines.map((l) => l.minor)),
    monthlyLines,
    paidThisMonthMinor: sumMinor(confirmed.filter((o) => inRange(o.date, month) && outgoing(o.ruleId)).map((o) => paidAmount(o) ?? 0)),
    leftThisMonthMinor: sumMinor(due.filter((d) => d.date <= month.end && d.rule.transactionType === "expense").map((d) => d.amountMinor)),
    rules: [...w.rules]
      .sort((a, b) => order[a.status] - order[b.status] || a.nextDueDate.localeCompare(b.nextDueDate))
      .map((rule) => {
        const s = scheduleOf(rule);
        return {
          rule,
          schedule: s ? describeSchedule(s) : "Schedule needs attention",
          monthlyMinor: rule.status === "active" ? monthlyEquivalentMinor(rule) : 0,
          lastPaid: lastPaid.get(rule.id) ?? null,
        };
      }),
    history: w.occurrences
      .filter((o) => o.status !== "scheduled")
      .sort((a, b) => b.date.localeCompare(a.date))
      .slice(0, 12)
      .map((occurrence) => ({ occurrence, title: titleById.get(occurrence.ruleId) ?? "Commitment", paidMinor: paidAmount(occurrence) })),
  };
}
