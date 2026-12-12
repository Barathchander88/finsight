import { CheckCircle2, Clock, Target } from "lucide-react";
import { Money } from "@/components/shared/money";
import type { GoalProgress } from "@/lib/calculations/goals";
import type { GoalInput } from "@/lib/calculations/types";
import { formatDate } from "@/lib/finance/dates";
import { formatBasisPoints } from "@/lib/finance/ratio";
import { cn } from "@/lib/utils";
import { AddButton } from "./add-button";
import { OverviewSection } from "./overview-section";

const STATUS = {
  achieved: { label: "Reached", icon: CheckCircle2, className: "text-income" },
  "in-progress": { label: "On the way", icon: Target, className: "text-savings" },
  overdue: { label: "Past target date", icon: Clock, className: "text-warning" },
  "no-deadline": { label: "No target date", icon: Target, className: "text-muted-foreground" },
} as const;

/** Savings goals are earmarks, not extra money: they never add to net worth. */
export function GoalsPanel({
  goals,
  currency,
  locale,
  className,
}: {
  goals: Array<{ goal: GoalInput; progress: GoalProgress }>;
  currency: string;
  locale: string;
  className?: string;
}) {
  return (
    <OverviewSection
      id="goals"
      title="Savings goals"
      description="Set aside from money you already have"
      action={<AddButton kind="goal" label="Add goal" />}
      className={className}
    >
      {goals.length === 0 ? (
        <div className="flex h-full min-h-40 flex-col items-center justify-center rounded-[12px] border border-dashed p-6 text-center">
          <p className="text-sm font-medium">No goals yet</p>
          <p className="mt-1 max-w-xs text-xs text-muted-foreground">
            An emergency fund of three to six months of commitments is a good first goal.
          </p>
        </div>
      ) : (
        <ul className="space-y-5">
          {goals.slice(0, 4).map(({ goal, progress }) => {
            const status = STATUS[progress.status];
            const Icon = status.icon;
            return (
              <li key={goal.id}>
                <div className="flex items-baseline justify-between gap-3">
                  <p className="truncate text-sm font-medium">{goal.name}</p>
                  <p className="tabular shrink-0 text-xs text-muted-foreground">
                    {progress.progress.available ? formatBasisPoints(progress.progress.basisPoints, 0) : "—"}
                  </p>
                </div>
                <div
                  className="mt-2 h-2 overflow-hidden rounded-full bg-muted"
                  role="progressbar"
                  aria-label={`${goal.name} progress`}
                  aria-valuemin={0}
                  aria-valuemax={100}
                  aria-valuenow={Math.round(progress.progressBarBp / 100)}
                >
                  <div
                    className={cn("h-full rounded-full", progress.status === "achieved" ? "bg-income" : "bg-savings")}
                    style={{ width: `${progress.progressBarBp / 100}%` }}
                  />
                </div>
                <div className="mt-2 flex flex-wrap items-center justify-between gap-x-3 gap-y-1 text-xs text-muted-foreground">
                  <span>
                    <Money minor={goal.currentMinor} currency={currency} locale={locale} trim className="font-medium text-foreground" /> of{" "}
                    <Money minor={goal.targetMinor} currency={currency} locale={locale} trim />
                    {goal.targetDate && <> by {formatDate(goal.targetDate)}</>}
                  </span>
                  <span className={cn("flex items-center gap-1", status.className)}>
                    <Icon className="size-3.5" aria-hidden />
                    {progress.status === "in-progress" && progress.requiredMonthlyMinor !== null ? (
                      <>
                        <Money minor={progress.requiredMonthlyMinor} currency={currency} locale={locale} trim />
                        /month for {progress.monthsLeft} {progress.monthsLeft === 1 ? "month" : "months"}
                      </>
                    ) : (
                      status.label
                    )}
                  </span>
                </div>
              </li>
            );
          })}
        </ul>
      )}
    </OverviewSection>
  );
}
