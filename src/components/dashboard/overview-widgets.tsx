import { ArrowLeftRight, Calculator, CircleAlert, CircleCheck, Info } from "lucide-react";
import Link from "next/link";
import { DonutChart } from "@/components/charts/donut-chart";
import { TrendChart } from "@/components/charts/trend-chart";
import { Money } from "@/components/shared/money";
import { ProgressBar } from "@/components/shared/progress-bar";
import { StatusBadge } from "@/components/shared/status-badge";
import type { CashPlan } from "@/lib/calculations/cash-plan";
import { addDays, dateParts, formatDayMonth, type IsoDate, monthName, relativeDays, weekdayName } from "@/lib/finance/dates";
import { formatBasisPoints, formatRatio } from "@/lib/finance/ratio";
import { sumMinor } from "@/lib/finance/money";
import type { OverviewExtras } from "@/lib/views/overview";
import { appHref, type Workspace } from "@/lib/workspace/types";
import { cn } from "@/lib/utils";
import { OverviewSection, SectionLink } from "./overview-section";

const HEALTH = {
  "on-track": { tone: "positive", label: "On track", bar: "income" },
  watch: { tone: "warning", label: "Watch", bar: "warning" },
  over: { tone: "negative", label: "Over", bar: "expense" },
  inactive: { tone: "muted", label: "Not running", bar: "default" },
} as const;

const ENTRY_LABELS = { transfer: "Transfer", refund: "Refund", adjustment: "Adjustment" } as const;

/**
 * The passbook: the last six posted entries as ruled rows, date · narration ·
 * signed amount, in tabular figures. Entries come from several accounts, so
 * there is no single running balance to show, and none is invented.
 */
export function PassbookSection({
  workspace: w,
  recent,
  className,
}: {
  workspace: Workspace;
  recent: OverviewExtras["recent"];
  className?: string;
}) {
  const { currency, locale } = w.settings;
  const liabilityIds = new Set(w.accounts.filter((a) => a.nature === "liability").map((a) => a.id));
  const accountNames = new Map(w.accounts.map((a) => [a.id, a.name]));
  const categories = new Map(w.categories.map((c) => [c.id, c.name]));

  return (
    <OverviewSection
      id="recent"
      title="Passbook"
      description="Your last six entries, newest first"
      action={<SectionLink href={appHref(w.mode, "/transactions")}>All transactions</SectionLink>}
      surface
      className={className}
    >
      {recent.length === 0 ? (
        <p className="py-6 text-center text-sm text-muted-foreground">No transactions yet. Use Quick add to record one.</p>
      ) : (
        <table className="w-full table-fixed text-sm">
          <colgroup>
            <col className="w-12" />
            <col />
            <col className="w-[8.5rem]" />
          </colgroup>
          <caption className="sr-only">Last six entries: date, narration and amount</caption>
          <thead className="sr-only">
            <tr>
              <th scope="col">Date</th>
              <th scope="col">Narration</th>
              <th scope="col">Amount</th>
            </tr>
          </thead>
          <tbody>
            {recent.map((t) => {
              const effect = liabilityIds.has(t.accountId) ? -t.accountDeltaMinor : t.accountDeltaMinor;
              const { day, month } = dateParts(t.date);
              const kind =
                t.type === "expense" || t.type === "income"
                  ? ((t.categoryId ? categories.get(t.categoryId) : undefined) ?? "Uncategorised")
                  : ENTRY_LABELS[t.type];
              return (
                <tr key={t.id} className="border-b border-rule last:border-0">
                  <td className="py-3 pr-3 align-top">
                    <span className="figure block text-[17px] leading-none font-semibold">{day}</span>
                    <span className="block text-[11px] text-muted-foreground">{monthName(month, "short")}</span>
                  </td>
                  <td className="min-w-0 py-3 pr-3 align-top">
                    <p className="truncate font-medium">{t.title}</p>
                    <p className="flex min-w-0 items-center gap-1 text-[12px] text-muted-foreground">
                      {t.type === "transfer" && <ArrowLeftRight className="size-3 shrink-0" aria-hidden />}
                      <span className="truncate">
                        {kind}
                        {accountNames.get(t.accountId) ? ` · ${accountNames.get(t.accountId)}` : ""}
                      </span>
                    </p>
                  </td>
                  <td className="py-3 text-right align-top whitespace-nowrap">
                    <Money
                      minor={effect}
                      currency={currency}
                      locale={locale}
                      signDisplay="always"
                      tone={effect > 0 ? "income" : "default"}
                      className="font-semibold"
                    />
                  </td>
                </tr>
              );
            })}
          </tbody>
        </table>
      )}
    </OverviewSection>
  );
}

/** Commitments due in the next seven days, from the same plan as the money calendar. */
export function BillsThisWeekSection({
  workspace: w,
  upcoming,
  today,
  className,
}: {
  workspace: Workspace;
  upcoming: CashPlan;
  today: IsoDate;
  className?: string;
}) {
  const { currency, locale } = w.settings;
  const end = addDays(today, 6);
  const bills = upcoming.events.filter((e) => e.kind === "commitment" && e.date <= end);
  const total = sumMinor(bills.map((b) => b.amountMinor));
  return (
    <OverviewSection
      id="bills-week"
      title="Bills this week"
      description={
        bills.length > 0 ? (
          <>
            <Money minor={total} currency={currency} locale={locale} trim className="font-medium text-foreground" /> due by{" "}
            {formatDayMonth(end)}
          </>
        ) : (
          `Nothing due by ${formatDayMonth(end)}`
        )
      }
      action={<SectionLink href="#calendar">Next 30 days</SectionLink>}
      className={className}
    >
      {bills.length > 0 ? (
        <ul className="divide-y divide-rule">
          {bills.map((b) => (
            <li key={b.id} className="flex items-baseline justify-between gap-3 py-2.5 text-sm">
              <div className="min-w-0">
                <p className="truncate font-medium">{b.label}</p>
                <p className="text-[12px] text-muted-foreground">
                  {weekdayName(b.date)} {formatDayMonth(b.date)} · {relativeDays(b.date, today)}
                </p>
              </div>
              <Money minor={b.amountMinor} currency={currency} locale={locale} trim className="shrink-0 font-semibold" />
            </li>
          ))}
        </ul>
      ) : (
        <p className="text-sm text-muted-foreground">
          No commitments fall due this week.{" "}
          <Link className="underline underline-offset-4" href={appHref(w.mode, "/recurring")}>
            Bills &amp; recurring
          </Link>
        </p>
      )}
    </OverviewSection>
  );
}

export function BudgetsSection({
  workspace: w,
  extras: x,
  className,
}: {
  workspace: Workspace;
  extras: OverviewExtras;
  className?: string;
}) {
  const { currency, locale } = w.settings;
  const href = (p: string) => appHref(w.mode, p);
  return (
    <OverviewSection
      id="budget-alerts"
      title="Budgets"
      description="Closest to their limit"
      action={<SectionLink href={href("/budgets")}>All budgets</SectionLink>}
      className={className}
    >
      {x.budgets.length === 0 ? (
        <p className="text-sm text-muted-foreground">
          No budgets running.{" "}
          <Link className="underline underline-offset-4" href={href("/budgets")}>
            Set one
          </Link>{" "}
          to see what&apos;s left.
        </p>
      ) : (
        <ul className="flex flex-col gap-4">
          {x.budgets.map((b) => {
            const h = HEALTH[b.health as keyof typeof HEALTH] ?? HEALTH.inactive;
            return (
              <li key={b.id}>
                <div className="mb-1.5 flex items-center justify-between gap-2 text-sm">
                  <span className="truncate font-medium">{b.name}</span>
                  <StatusBadge tone={h.tone}>{h.label}</StatusBadge>
                </div>
                <ProgressBar bp={b.bp} tone={h.bar} markerBp={b.markerBp} label={`${b.name}: ${formatBasisPoints(b.bp, 0)} used`} />
                <p className="mt-1 text-xs text-muted-foreground">
                  <Money minor={b.spentMinor} currency={currency} locale={locale} trim /> of{" "}
                  <Money minor={b.availableMinor} currency={currency} locale={locale} trim /> · {formatBasisPoints(b.bp, 0)}
                </p>
              </li>
            );
          })}
        </ul>
      )}
    </OverviewSection>
  );
}

/** Income against expenses by month, and where this period's money went. */
export function TrendsSections({
  workspace: w,
  extras: x,
  periodLabel,
  className,
}: {
  workspace: Workspace;
  extras: OverviewExtras;
  periodLabel: string;
  className?: string;
}) {
  const { currency, locale } = w.settings;
  const hasMonths = x.months.some((m) => m.income !== 0 || m.expenses !== 0);
  if (!hasMonths) return null;
  return (
    <div className={cn("grid min-w-0 gap-6 xl:grid-cols-[1.4fr_1fr]", className)}>
      <OverviewSection id="income-vs-expenses" title="Income and expenses" description="Last six months, posted entries only">
        <TrendChart
          kind="bars"
          title="Income and expenses by month"
          summary={`Income and expenses for the last ${x.months.length} months.`}
          data={x.months}
          xKey="label"
          series={[
            { key: "income", label: "Income", color: 0 },
            { key: "expenses", label: "Expenses", color: 1 },
          ]}
          legendTotals={{ income: sumMinor(x.months.map((m) => m.income)), expenses: sumMinor(x.months.map((m) => m.expenses)) }}
          currency={currency}
          locale={locale}
        />
      </OverviewSection>
      <OverviewSection id="spending" title="Where the money went" description={periodLabel}>
        {x.spending.slices.length === 0 ? (
          <p className="py-10 text-center text-sm text-muted-foreground">No spending recorded in this period.</p>
        ) : (
          <DonutChart
            title="Spending by category"
            summary={`Spending by category, ${periodLabel}. Select a category to see its transactions.`}
            slices={x.spending.slices}
            totalMinor={x.spending.totalMinor}
            totalLabel="Spent"
            currency={currency}
            locale={locale}
          />
        )}
      </OverviewSection>
    </div>
  );
}

export function ObservationsSection({ extras: x, className }: { extras: OverviewExtras; className?: string }) {
  return (
    <OverviewSection
      id="observations"
      title="Observations"
      description={
        <span className="inline-flex items-center gap-1">
          <Calculator className="size-3.5" aria-hidden />
          Computed from your records by fixed rules. Not AI.
        </span>
      }
      className={className}
    >
      {x.observations.length === 0 ? (
        <p className="text-sm text-muted-foreground">Nothing stands out right now.</p>
      ) : (
        <ul className="divide-y divide-rule">
          {x.observations.slice(0, 6).map((o) => {
            const Icon = o.tone === "attention" ? CircleAlert : o.tone === "positive" ? CircleCheck : Info;
            return (
              <li key={o.id} className="flex gap-3 py-3 first:pt-0">
                <Icon
                  className={cn(
                    "mt-0.5 size-4 shrink-0",
                    o.tone === "attention" ? "text-warning" : o.tone === "positive" ? "text-income" : "text-muted-foreground",
                  )}
                  aria-hidden
                />
                <div className="min-w-0">
                  <Link href={o.href} className="text-sm font-medium hover:underline">
                    {o.title}
                  </Link>
                  <p className="mt-0.5 text-[13px] text-muted-foreground">{o.detail}</p>
                </div>
              </li>
            );
          })}
        </ul>
      )}
    </OverviewSection>
  );
}

export function HoldingsSections({
  workspace: w,
  extras: x,
  className,
}: {
  workspace: Workspace;
  extras: OverviewExtras;
  className?: string;
}) {
  const { currency, locale } = w.settings;
  const href = (p: string) => appHref(w.mode, p);
  return (
    <div className={cn("grid min-w-0 gap-6 sm:grid-cols-2 lg:grid-cols-1 xl:grid-cols-2", className)}>
      <OverviewSection id="investments-summary" title="Investments" action={<SectionLink href={href("/investments")}>Open</SectionLink>}>
        {x.investments ? (
          <div>
            <p className="text-xs text-muted-foreground">Current value · {x.investments.count} holdings</p>
            <p className="mt-1 text-[1.6rem] leading-none">
              <Money minor={x.investments.valueMinor} currency={currency} locale={locale} display />
            </p>
            <p className="mt-2 text-xs text-muted-foreground">
              Invested <Money minor={x.investments.investedMinor} currency={currency} locale={locale} trim /> · simple return{" "}
              <span className="font-medium text-foreground">{formatRatio(x.investments.simpleReturn, 1, "always") ?? "—"}</span>
            </p>
          </div>
        ) : (
          <p className="text-sm text-muted-foreground">No holdings recorded.</p>
        )}
      </OverviewSection>
      <OverviewSection id="debts-summary" title="Debts" action={<SectionLink href={href("/debts")}>Open</SectionLink>}>
        {x.debts ? (
          <div>
            <p className="text-xs text-muted-foreground">Outstanding · {x.debts.count} debts</p>
            <p className="mt-1 text-[1.6rem] leading-none">
              <Money minor={x.debts.outstandingMinor} currency={currency} locale={locale} display tone="expense" />
            </p>
            <p className="mt-2 text-xs text-muted-foreground">
              Due each month{" "}
              <Money minor={x.debts.monthlyObligationMinor} currency={currency} locale={locale} className="font-medium text-foreground" />
            </p>
          </div>
        ) : (
          <p className="text-sm text-muted-foreground">No debts recorded.</p>
        )}
      </OverviewSection>
    </div>
  );
}
