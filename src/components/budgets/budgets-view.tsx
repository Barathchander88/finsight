import { PiggyBank } from "lucide-react";
import Link from "next/link";
import { PageHeader, Panel } from "@/components/shared/panel";
import { EmptyState } from "@/components/shared/empty-state";
import { Money } from "@/components/shared/money";
import { ProgressBar } from "@/components/shared/progress-bar";
import { Stat } from "@/components/shared/stat";
import { type StatusTone, StatusBadge } from "@/components/shared/status-badge";
import { Button } from "@/components/ui/button";
import type { BudgetHealth } from "@/lib/calculations/budgets";
import { type DateFormatPreference, formatDate } from "@/lib/finance/dates";
import { formatBasisPoints, formatRatio } from "@/lib/finance/ratio";
import { cn } from "@/lib/utils";
import { BUDGET_PERIOD_LABELS } from "@/lib/validation/budgets";
import { type BudgetRow, budgetsView } from "@/lib/views/budgets";
import { categoryOptions } from "@/lib/workspace/prefs";
import { appHref, type Workspace } from "@/lib/workspace/types";
import { AddBudgetButton, BudgetActions } from "./budget-actions";

const HEALTH: Record<BudgetHealth, { tone: StatusTone; text: string; bar: "income" | "warning" | "expense" | "default" }> = {
  "on-track": { tone: "positive", text: "On track", bar: "income" },
  watch: { tone: "warning", text: "Watch", bar: "warning" },
  over: { tone: "negative", text: "Over budget", bar: "expense" },
  inactive: { tone: "muted", text: "Not running", bar: "default" },
};

export function BudgetsView({ workspace: w }: { workspace: Workspace }) {
  const { currency, locale, dateFormat } = w.settings;
  const v = budgetsView(w);
  const categories = categoryOptions(w, "expense");
  const categoryRows = v.rows.filter((r) => r.budget.categoryId !== null);
  const remaining = v.categoryBudgetedMinor - v.categorySpentMinor;

  return (
    <>
      <PageHeader
        title="Budgets"
        description="Spending counts posted expenses minus refunds in each budget's categories, including sub-categories."
        actions={<AddBudgetButton categories={categories} />}
      />

      {v.rows.length === 0 ? (
        <EmptyState icon={PiggyBank} title="Set your first budget" action={<AddBudgetButton categories={categories} />}>
          Pick a category such as Food, set a monthly amount, and FinSight shows how much is left each day and warns you before you go over.
        </EmptyState>
      ) : (
        <div className="flex flex-col gap-6">
          <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
            <Stat
              label="Budgeted"
              minor={v.categoryBudgetedMinor}
              currency={currency}
              locale={locale}
              hint={`${categoryRows.filter((r) => r.status.health !== "inactive").length} category budgets, this period`}
            />
            <Stat
              label="Spent against them"
              minor={v.categorySpentMinor}
              currency={currency}
              locale={locale}
              hint={v.categoryUtilisation.available ? `${formatBasisPoints(v.categoryUtilisation.basisPoints, 0)} used` : undefined}
              slip={{
                title: "Spent against category budgets",
                formula: "Posted expenses − refunds in each budget's categories, during its current period",
                lines: [
                  ...categoryRows
                    .filter((r) => r.status.health !== "inactive")
                    .map((r, i) => ({ op: (i === 0 ? "" : "+") as "" | "+", label: r.budget.name, minor: r.status.spentMinor })),
                  { op: "=", label: "Spent", minor: v.categorySpentMinor },
                ],
                basis: [
                  "The All spending budget overlaps the others, so it is shown separately.",
                  "Pending entries are left out until they post.",
                ],
              }}
            />
            <Stat
              label={remaining >= 0 ? "Left to spend" : "Over in total"}
              minor={Math.abs(remaining)}
              currency={currency}
              locale={locale}
              tone={remaining >= 0 ? "income" : "expense"}
              slip={{
                title: remaining >= 0 ? "Left to spend" : "Over in total",
                formula: "Budgeted (including any carried over) − spent",
                lines: [
                  { op: "", label: "Budgeted", minor: v.categoryBudgetedMinor },
                  { op: "−", label: "Spent", minor: v.categorySpentMinor },
                  { op: "=", label: remaining >= 0 ? "Left" : "Over", minor: remaining },
                ],
                basis: ["Category budgets in their current period only."],
              }}
            />
            <Stat
              label="Need attention"
              text={String(v.overCount + v.watchCount)}
              currency={currency}
              locale={locale}
              hint={
                v.overCount + v.watchCount === 0 ? "Every budget is on track" : `${v.overCount} over · ${v.watchCount} past the warning`
              }
            />
          </div>

          {v.overall && <BudgetCard row={v.overall} w={w} dateFormat={dateFormat} categories={categories} wide />}

          {categoryRows.length > 0 && (
            <section aria-label="Category budgets" className="grid gap-4 md:grid-cols-2 xl:grid-cols-3">
              {categoryRows.map((r) => (
                <BudgetCard key={r.budget.id} row={r} w={w} dateFormat={dateFormat} categories={categories} />
              ))}
            </section>
          )}

          <Panel title="Spending without a budget" description="This month, by top-level category, leaving out budgeted sub-categories">
            {v.unbudgeted.length === 0 ? (
              <p className="py-4 text-sm text-muted-foreground">Every category you spent in this month has a budget.</p>
            ) : (
              <ul className="divide-y divide-rule">
                {v.unbudgeted.map((c) => (
                  <li key={c.categoryId} className="flex items-center gap-3 py-2.5">
                    <span
                      aria-hidden
                      className="size-2.5 shrink-0 rounded-full"
                      style={{ background: c.colour ?? "var(--muted-foreground)" }}
                    />
                    <span className="min-w-0 flex-1 truncate text-sm font-medium">{c.name}</span>
                    <Money minor={c.spentMinor} currency={currency} locale={locale} className="text-sm font-semibold" />
                    {c.categoryId !== "uncategorised" && (
                      <AddBudgetButton categories={categories} categoryId={c.categoryId} name={c.name} label="Budget it" variant="ghost" />
                    )}
                  </li>
                ))}
              </ul>
            )}
          </Panel>
        </div>
      )}
    </>
  );
}

function BudgetCard({
  row: r,
  w,
  dateFormat,
  categories,
  wide,
}: {
  row: BudgetRow;
  w: Workspace;
  dateFormat: DateFormatPreference;
  categories: ReturnType<typeof categoryOptions>;
  wide?: boolean;
}) {
  const { currency, locale } = w.settings;
  const s = r.status;
  const h = HEALTH[s.health];
  const used = formatRatio(s.utilisation, 0);
  const over = s.remainingMinor < 0;

  return (
    <article
      aria-labelledby={`budget-${r.budget.id}`}
      className={cn("flex flex-col gap-3 rounded-lg border bg-card p-5", wide && "md:flex-row md:items-center md:gap-8")}
    >
      <div className={cn("flex min-w-0 flex-col gap-1", wide && "md:w-64")}>
        <div className="flex items-start justify-between gap-2">
          <div className="flex min-w-0 items-center gap-2">
            <span aria-hidden className="size-2.5 shrink-0 rounded-full" style={{ background: r.colour ?? "var(--primary)" }} />
            <h3 id={`budget-${r.budget.id}`} className="truncate text-[15px] font-semibold">
              {r.budget.name}
            </h3>
          </div>
          {!wide && <BudgetActions budget={r.budget} categories={categories} />}
        </div>
        <p className="text-xs text-muted-foreground">
          {r.categoryName} · {BUDGET_PERIOD_LABELS[r.budget.period]}
          {s.window ? ` · ${formatDate(s.window.start, dateFormat)} – ${formatDate(s.window.end, dateFormat)}` : ""}
        </p>
      </div>

      <div className="flex min-w-0 flex-1 flex-col gap-2">
        <div className="flex items-baseline justify-between gap-2">
          <p className="text-sm">
            <Money minor={s.spentMinor} currency={currency} locale={locale} className="font-semibold" />
            <span className="text-muted-foreground">
              {" "}
              of <Money minor={s.availableMinor} currency={currency} locale={locale} trim />
            </span>
          </p>
          <StatusBadge tone={h.tone}>
            {h.text}
            {used && s.health !== "inactive" ? ` · ${used}` : ""}
          </StatusBadge>
        </div>
        <ProgressBar
          bp={s.barBp}
          tone={h.bar}
          markerBp={r.budget.alertThresholdPercent * 100}
          label={`${r.budget.name}: ${used ?? "0%"} used; warning at ${r.budget.alertThresholdPercent}%`}
        />
        <div className="flex flex-wrap items-center justify-between gap-x-3 gap-y-1 text-xs text-muted-foreground">
          <span>
            {s.health === "inactive" ? (
              "Outside its dates"
            ) : over ? (
              <span className="font-medium text-expense">
                Over by <Money minor={-s.remainingMinor} currency={currency} locale={locale} trim />
              </span>
            ) : (
              <>
                <Money minor={s.remainingMinor} currency={currency} locale={locale} trim className="font-medium text-foreground" /> left
                {s.daysLeft !== null && ` · ${s.daysLeft} day${s.daysLeft === 1 ? "" : "s"} to go`}
                {s.dailyAllowanceMinor !== null && (
                  <>
                    {" "}
                    · about <Money minor={s.dailyAllowanceMinor} currency={currency} locale={locale} trim /> a day
                  </>
                )}
              </>
            )}
          </span>
          {s.carriedMinor > 0 && (
            <span>
              Includes <Money minor={s.carriedMinor} currency={currency} locale={locale} trim /> carried over
            </span>
          )}
        </div>
      </div>

      <div className={cn("flex items-center gap-2", wide ? "md:flex-col md:items-end" : "justify-end")}>
        <Button asChild size="sm" variant="ghost">
          <Link href={appHref(w.mode, `/transactions?${r.transactionsQuery}`)}>See spending</Link>
        </Button>
        {wide && <BudgetActions budget={r.budget} categories={categories} />}
      </div>
    </article>
  );
}
