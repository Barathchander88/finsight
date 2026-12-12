/**
 * Savings-goal progress (PRD §12.5).
 *
 * progress  = current ÷ target × 100
 * remaining = target − current (never below zero)
 * required  = remaining ÷ contribution months left, rounded UP to the paisa so
 *             following the plan always reaches the target.
 *
 * Contribution months count the current month: on 11 Dec with a 31 Mar target
 * the months are Dec, Jan, Feb and Mar → 4.
 */
import { type IsoDate, monthIndex } from "@/lib/finance/dates";
import { type Ratio, ceilDivMinor, ratio } from "@/lib/finance/ratio";
import type { GoalInput } from "./types";

export type GoalStatus = "achieved" | "in-progress" | "overdue" | "no-deadline";

export interface GoalProgress {
  goalId: string;
  progress: Ratio;
  /** Progress clamped to 0–10000 bp for progress bars. */
  progressBarBp: number;
  remainingMinor: number;
  monthsLeft: number | null;
  requiredMonthlyMinor: number | null;
  status: GoalStatus;
}

export function goalProgress(goal: GoalInput, today: IsoDate): GoalProgress {
  const remainingMinor = Math.max(goal.targetMinor - goal.currentMinor, 0);
  const progress = ratio(goal.currentMinor, goal.targetMinor);
  const progressBarBp = progress.available ? Math.min(Math.max(progress.basisPoints, 0), 10_000) : 0;

  if (remainingMinor === 0) {
    return { goalId: goal.id, progress, progressBarBp, remainingMinor, monthsLeft: 0, requiredMonthlyMinor: 0, status: "achieved" };
  }
  if (!goal.targetDate) {
    return {
      goalId: goal.id,
      progress,
      progressBarBp,
      remainingMinor,
      monthsLeft: null,
      requiredMonthlyMinor: null,
      status: "no-deadline",
    };
  }
  if (goal.targetDate < today) {
    return {
      goalId: goal.id,
      progress,
      progressBarBp,
      remainingMinor,
      monthsLeft: 0,
      requiredMonthlyMinor: remainingMinor,
      status: "overdue",
    };
  }
  const monthsLeft = monthIndex(goal.targetDate) - monthIndex(today) + 1;
  return {
    goalId: goal.id,
    progress,
    progressBarBp,
    remainingMinor,
    monthsLeft,
    requiredMonthlyMinor: ceilDivMinor(remainingMinor, monthsLeft),
    status: "in-progress",
  };
}
