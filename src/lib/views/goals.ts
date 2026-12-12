/**
 * The Goals module's figures, computed from a workspace.
 *
 * Saved amounts come from the goal itself (kept in step with contributions by
 * the database). The pace estimate uses the net of contributions and
 * withdrawals over the last three full calendar months, divided by three.
 * No estimate is shown when that pace is zero or negative.
 */
import { type GoalProgress, goalProgress } from "@/lib/calculations/goals";
import type { Goal, GoalContribution } from "@/lib/data/rows";
import { type DateRange, type IsoDate, addDays, addMonths, monthIndex, fromMonthIndex, startOfMonth } from "@/lib/finance/dates";
import { sumMinor } from "@/lib/finance/money";
import type { Workspace } from "@/lib/workspace/types";

export const PACE_MONTHS = 3;

export interface GoalCard {
  goal: Goal;
  progress: GoalProgress;
  /** Net contributed per month over the pace window; null when there were none. */
  averageMonthlyMinor: number | null;
  paceWindow: DateRange;
  /** First day of the month the goal would be reached at the current pace. */
  estimatedMonth: IsoDate | null;
  /** true/false when there is both a deadline and an estimate. */
  onTrack: boolean | null;
  /** Newest first. */
  contributions: GoalContribution[];
}

export interface GoalsView {
  active: GoalCard[];
  achieved: GoalCard[];
  paused: GoalCard[];
  archived: GoalCard[];
  savedMinor: number;
  targetMinor: number;
  remainingMinor: number;
  /** Sum of the monthly amounts needed across active goals with a deadline. */
  requiredMonthlyMinor: number;
  contributedThisMonthMinor: number;
}

/** The last three full calendar months before today's month. */
export function paceWindow(today: IsoDate): DateRange {
  const thisMonth = startOfMonth(today);
  return { start: addMonths(thisMonth, -PACE_MONTHS), end: addDays(thisMonth, -1) };
}

/** Net contributed ÷ months, rounded down to the paisa (never overstates the pace). */
export function averageMonthly(contributions: readonly GoalContribution[], window: DateRange, months = PACE_MONTHS): number | null {
  const inWindow = contributions.filter((c) => c.date >= window.start && c.date <= window.end);
  if (inWindow.length === 0) return null;
  const net = sumMinor(inWindow.map((c) => c.amountMinor));
  return Number(BigInt(net) / BigInt(months));
}

/** Month the remaining amount is reached, counting this month as the first. */
export function estimatedCompletion(remainingMinor: number, monthlyMinor: number | null, today: IsoDate): IsoDate | null {
  if (remainingMinor <= 0) return startOfMonth(today);
  if (monthlyMinor === null || monthlyMinor <= 0) return null;
  const months = Number((BigInt(remainingMinor) + BigInt(monthlyMinor) - 1n) / BigInt(monthlyMinor));
  if (months > 1200) return null; // more than a century away: not a useful estimate
  return fromMonthIndex(monthIndex(today) + months - 1);
}

export function goalCard(goal: Goal, contributions: readonly GoalContribution[], today: IsoDate): GoalCard {
  const own = contributions.filter((c) => c.goalId === goal.id).sort((a, b) => b.date.localeCompare(a.date) || b.id.localeCompare(a.id));
  const progress = goalProgress(goal, today);
  const window = paceWindow(today);
  const averageMonthlyMinor = averageMonthly(own, window);
  const estimatedMonth = progress.status === "achieved" ? null : estimatedCompletion(progress.remainingMinor, averageMonthlyMinor, today);
  const onTrack = goal.targetDate && estimatedMonth ? estimatedMonth <= startOfMonth(goal.targetDate) : null;
  return { goal, progress, averageMonthlyMinor, paceWindow: window, estimatedMonth, onTrack, contributions: own };
}

const PRIORITY_ORDER = { high: 0, medium: 1, low: 2 } as const;

export function goalsView(w: Workspace): GoalsView {
  const today = w.settings.today;
  const cards = w.goals.map((g) => goalCard(g, w.contributions, today));
  const byPriority = (a: GoalCard, b: GoalCard) =>
    PRIORITY_ORDER[a.goal.priority] - PRIORITY_ORDER[b.goal.priority] ||
    (a.goal.targetDate ?? "9999").localeCompare(b.goal.targetDate ?? "9999");
  const isAchieved = (c: GoalCard) => c.goal.status === "achieved" || (c.goal.status === "active" && c.progress.status === "achieved");
  const active = cards.filter((c) => c.goal.status === "active" && !isAchieved(c)).sort(byPriority);
  const achieved = cards.filter((c) => c.goal.status !== "archived" && c.goal.status !== "paused" && isAchieved(c));
  const paused = cards.filter((c) => c.goal.status === "paused");
  const archived = cards.filter((c) => c.goal.status === "archived");
  const open = [...active, ...paused];
  const thisMonth = startOfMonth(today);

  return {
    active,
    achieved,
    paused,
    archived,
    savedMinor: sumMinor([...open, ...achieved].map((c) => c.goal.currentMinor)),
    targetMinor: sumMinor([...open, ...achieved].map((c) => c.goal.targetMinor)),
    remainingMinor: sumMinor(open.map((c) => c.progress.remainingMinor)),
    requiredMonthlyMinor: sumMinor(active.map((c) => (c.progress.status === "in-progress" ? (c.progress.requiredMonthlyMinor ?? 0) : 0))),
    contributedThisMonthMinor: sumMinor(
      w.contributions
        .filter((c) => c.date >= thisMonth && c.date <= today && w.goals.some((g) => g.id === c.goalId && g.status !== "archived"))
        .map((c) => c.amountMinor),
    ),
  };
}
