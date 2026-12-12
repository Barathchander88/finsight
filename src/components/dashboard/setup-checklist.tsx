"use client";

import { Check } from "lucide-react";
import { openQuickAdd, type QuickAddKind } from "@/components/layout/quick-add-events";
import { cn } from "@/lib/utils";
import { Panel } from "./panel";

interface Step {
  kind: QuickAddKind | null;
  title: string;
  detail: string;
  done: boolean;
}

/**
 * What FinSight still needs before every figure on the Overview can be
 * calculated. Steps are ordered by how much they unlock.
 */
export function SetupChecklist({
  counts,
}: {
  counts: { accounts: number; incomeSources: number; commitments: number; goals: number; postedEntries: number };
}) {
  const steps: Step[] = [
    {
      kind: "account",
      title: "Add your accounts",
      detail: "Bank, cash and card balances make up your net worth.",
      done: counts.accounts > 0,
    },
    {
      kind: "income",
      title: "Add your income",
      detail: "Pay dates drive the money calendar and the month forecast.",
      done: counts.incomeSources > 0,
    },
    {
      kind: "commitment",
      title: "Add regular commitments",
      detail: "Rent, bills and family support are planned before they leave.",
      done: counts.commitments > 0,
    },
    { kind: "goal", title: "Set a savings goal", detail: "See how much to set aside each month to reach it.", done: counts.goals > 0 },
    {
      kind: null,
      title: "Record transactions",
      detail: "Income, spending and savings rate come from posted transactions. Arrives with the Transactions module.",
      done: counts.postedEntries > 0,
    },
  ];
  const done = steps.filter((s) => s.done).length;

  return (
    <Panel
      id="setup"
      title="Finish setting up"
      description={`${done} of ${steps.length} done`}
      action={
        <div className="flex gap-1 pt-2" aria-hidden>
          {steps.map((s, i) => (
            <span key={i} className={cn("h-1.5 w-5 rounded-full", s.done ? "bg-income" : "bg-muted")} />
          ))}
        </div>
      }
    >
      <ol className="space-y-1">
        {steps.map((step) => {
          const body = (
            <>
              <span
                className={cn(
                  "mt-0.5 grid size-5 shrink-0 place-items-center rounded-full border",
                  step.done ? "border-income bg-income text-white dark:text-background" : "border-border",
                )}
              >
                {step.done && <Check className="size-3" strokeWidth={3} aria-hidden />}
              </span>
              <span className="min-w-0">
                <span className={cn("block text-sm font-medium", step.done && "text-muted-foreground line-through decoration-1")}>
                  {step.title}
                  <span className="sr-only">{step.done ? " (done)" : " (to do)"}</span>
                </span>
                <span className="mt-0.5 block text-xs text-muted-foreground">{step.detail}</span>
              </span>
            </>
          );
          return (
            <li key={step.title}>
              {step.kind && !step.done ? (
                <button
                  type="button"
                  onClick={() => openQuickAdd(step.kind!)}
                  className="flex w-full items-start gap-3 rounded-lg p-2 text-left transition-colors hover:bg-muted focus-visible:ring-2 focus-visible:ring-ring focus-visible:outline-none"
                >
                  {body}
                </button>
              ) : (
                <div className="flex items-start gap-3 p-2">{body}</div>
              )}
            </li>
          );
        })}
      </ol>
    </Panel>
  );
}
