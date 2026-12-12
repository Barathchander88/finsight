import { Banknote, TrendingUp } from "lucide-react";
import { TrendChart } from "@/components/charts/trend-chart";
import { AddButton } from "@/components/dashboard/add-button";
import { PageHeader, Panel } from "@/components/shared/panel";
import { EmptyState } from "@/components/shared/empty-state";
import { Money } from "@/components/shared/money";
import { Stat } from "@/components/shared/stat";
import { type StatusTone, StatusBadge } from "@/components/shared/status-badge";
import { TransactionList } from "@/components/shared/transaction-list";
import type { ExpectedPayment } from "@/lib/calculations/income";
import { formatDate, monthName, dateParts, relativeDays } from "@/lib/finance/dates";
import { formatMoney, sumMinor } from "@/lib/finance/money";
import { formatBasisPoints, formatRatio } from "@/lib/finance/ratio";
import { INCOME_TYPE_LABELS } from "@/lib/validation/setup";
import { incomeView } from "@/lib/views/income";
import { accountOptions } from "@/lib/workspace/prefs";
import type { Workspace } from "@/lib/workspace/types";
import { ExpectedPaymentActions, RecordPaymentButton, SourceActions } from "./income-actions";

function expectedBadge(p: ExpectedPayment, currency: string, locale: string): { tone: StatusTone; text: React.ReactNode } {
  switch (p.status) {
    case "awaiting":
      return { tone: "warning", text: `Late by ${p.daysLate} day${p.daysLate === 1 ? "" : "s"}` };
    case "delayed":
      return { tone: "warning", text: "Delayed" };
    case "partial":
      return {
        tone: "info",
        text: (
          <>
            <Money minor={p.receivedMinor} currency={currency} locale={locale} trim /> received
          </>
        ),
      };
    case "expected":
      return { tone: "neutral", text: "Expected" };
  }
}

export function IncomeView({ workspace: w }: { workspace: Workspace }) {
  const { currency, locale, dateFormat } = w.settings;
  const v = incomeView(w);
  const accounts = accountOptions(w).filter((a) => a.isActive);
  const monthLabel = monthName(dateParts(v.today).month);
  const growth = v.analytics.growth ? formatRatio(v.analytics.growth, 1, "always") : null;
  const chartTotal = sumMinor(v.series.map((m) => m.incomeMinor));

  return (
    <>
      <PageHeader
        title="Income"
        description="Expected pay is a forecast. Only money you record as received counts as income."
        actions={<AddButton kind="income" label="Add income source" variant="default" />}
      />

      {w.incomeSources.length === 0 && v.recent.length === 0 ? (
        <EmptyState
          icon={Banknote}
          title="Add who pays you"
          action={<AddButton kind="income" label="Add income source" variant="default" />}
        >
          Add your salary or regular clients with their pay schedule. FinSight then reminds you when pay is due and flags it when it&apos;s
          late.
        </EmptyState>
      ) : (
        <div className="flex flex-col gap-6">
          <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
            <Stat
              label={`Received in ${monthLabel}`}
              minor={v.thisMonth.receivedMinor}
              currency={currency}
              locale={locale}
              tone="income"
              slip={{
                title: `Income received · ${monthLabel}`,
                formula: "Posted income entries dated this month",
                lines: [
                  { op: "", label: "From scheduled pay", minor: v.thisMonth.receivedFromScheduledMinor },
                  { op: "+", label: "Other income", minor: v.otherIncomeThisMonthMinor },
                  { op: "=", label: "Received", minor: v.thisMonth.receivedMinor },
                ],
                basis: ["Pending and deleted entries are left out.", "Transfers between your own accounts are not income."],
              }}
            />
            <Stat
              label={`Expected in ${monthLabel}`}
              minor={v.thisMonth.expectedMinor}
              currency={currency}
              locale={locale}
              hint={
                v.thisMonth.outstandingMinor > 0 ? (
                  <>
                    <Money minor={v.thisMonth.outstandingMinor} currency={currency} locale={locale} trim /> still to come
                  </>
                ) : (
                  "Everything expected has arrived"
                )
              }
              slip={{
                title: `Expected pay · ${monthLabel}`,
                formula: "Scheduled pay dates this month × take-home amount",
                lines: [
                  { op: "", label: "Expected", minor: v.thisMonth.expectedMinor },
                  { op: "−", label: "Received against it", minor: v.thisMonth.expectedMinor - v.thisMonth.outstandingMinor },
                  { op: "=", label: "Still to come", minor: v.thisMonth.outstandingMinor },
                ],
                basis: [
                  "Irregular income has no schedule, so it is never expected.",
                  "Payments marked as not coming are left out.",
                  ...(v.thisMonth.coverage.available
                    ? [`${formatBasisPoints(v.thisMonth.coverage.basisPoints, 0)} of expected pay has arrived.`]
                    : []),
                ],
              }}
            />
            <Stat
              label="Average per month"
              minor={v.analytics.averageMonthlyMinor}
              currency={currency}
              locale={locale}
              hint={
                v.analytics.monthsWithIncome > 0
                  ? `Over ${v.analytics.monthsWithIncome} complete month${v.analytics.monthsWithIncome === 1 ? "" : "s"} with income`
                  : "Needs one complete month of income"
              }
              slip={
                v.analytics.averageMonthlyMinor !== null
                  ? {
                      title: "Average monthly income",
                      formula: "Total income in complete months ÷ number of those months",
                      lines: [
                        { op: "", label: "Lowest month", minor: v.analytics.lowestMinor ?? 0 },
                        { op: "", label: "Highest month", minor: v.analytics.highestMinor ?? 0 },
                        { op: "=", label: "Average", minor: v.analytics.averageMonthlyMinor },
                      ],
                      basis: [
                        `The current month (${monthLabel}) is still in progress, so it is left out.`,
                        "Months with no income at all are left out.",
                      ],
                    }
                  : undefined
              }
            />
            <Stat
              label="Change over the period"
              text={growth ?? "—"}
              currency={currency}
              locale={locale}
              hint={growth ? "Latest complete month vs the first one shown" : "Needs two complete months of income"}
            />
          </div>

          <div className="grid gap-6 lg:grid-cols-5">
            <Panel
              title="Expected pay"
              description={
                v.needsAttention > 0 ? `${v.needsAttention} need${v.needsAttention === 1 ? "s" : ""} your attention` : "Next 45 days"
              }
              className="lg:col-span-3"
              bodyClassName="px-0 pb-1"
            >
              {v.expected.length === 0 ? (
                <p className="px-5 pb-4 text-sm text-muted-foreground">No scheduled pay in the next 45 days.</p>
              ) : (
                <ul className="divide-y divide-rule border-t border-rule">
                  {v.expected.map((p) => {
                    const badge = expectedBadge(p, currency, locale);
                    const source = w.incomeSources.find((s) => s.id === p.sourceId);
                    return (
                      <li key={`${p.sourceId}:${p.date}`} className="flex flex-wrap items-center gap-3 px-5 py-3">
                        <div className="w-16 shrink-0 text-center">
                          <p className="text-[11px] font-medium text-muted-foreground uppercase">
                            {monthName(dateParts(p.date).month, "short")}
                          </p>
                          <p className="font-heading text-xl leading-none">{dateParts(p.date).day}</p>
                        </div>
                        <div className="min-w-0 flex-1">
                          <p className="truncate text-sm font-semibold">{p.sourceName}</p>
                          <p className="text-xs text-muted-foreground">{relativeDays(p.date, v.today)}</p>
                        </div>
                        <StatusBadge tone={badge.tone}>{badge.text}</StatusBadge>
                        <Money
                          minor={p.outstandingMinor}
                          currency={currency}
                          locale={locale}
                          className="w-28 text-right text-sm font-semibold"
                        />
                        <ExpectedPaymentActions
                          accounts={accounts}
                          target={{
                            sourceId: p.sourceId,
                            sourceName: p.sourceName,
                            expectedDate: p.date,
                            amountMinor: p.outstandingMinor,
                            defaultAccountId: source?.defaultAccountId ?? null,
                          }}
                        />
                      </li>
                    );
                  })}
                </ul>
              )}
            </Panel>

            <Panel title="Income sources" className="lg:col-span-2" bodyClassName="px-0 pb-1">
              <ul className="divide-y divide-rule border-t border-rule">
                {v.sources.map((r) => (
                  <li key={r.source.id} className="flex items-start gap-3 px-5 py-3">
                    <div className="min-w-0 flex-1">
                      <p className="truncate text-sm font-semibold">{r.source.name}</p>
                      <p className="text-xs text-muted-foreground">
                        {INCOME_TYPE_LABELS[r.source.incomeType]} · {r.schedule}
                      </p>
                      <p className="mt-1 text-xs text-muted-foreground">
                        {r.lastReceived ? (
                          <>
                            Last paid <Money minor={r.lastReceived.amountMinor} currency={currency} locale={locale} trim /> on{" "}
                            {formatDate(r.lastReceived.date, dateFormat)}
                          </>
                        ) : (
                          "Nothing received yet"
                        )}
                      </p>
                      <div className="mt-2 flex flex-wrap items-center gap-2">
                        {!r.source.isActive && <StatusBadge tone="muted">Paused</StatusBadge>}
                        {r.source.isActive && r.source.frequency === "irregular" && (
                          <RecordPaymentButton source={r.source} accounts={accounts} />
                        )}
                      </div>
                    </div>
                    <div className="text-right">
                      <Money minor={r.source.netAmountMinor} currency={currency} locale={locale} trim className="text-sm font-semibold" />
                      <p className="text-xs text-muted-foreground">{r.source.frequency === "irregular" ? "typical" : "take-home"}</p>
                    </div>
                    <SourceActions source={r.source} accounts={accounts} />
                  </li>
                ))}
              </ul>
            </Panel>
          </div>

          <Panel title="Income by month" description={`Posted income, last ${v.series.length} months`}>
            <TrendChart
              kind="bars"
              title="Income by month"
              summary={
                v.analytics.averageMonthlyMinor !== null
                  ? `Income over the last ${v.series.length} months. Complete months averaged ${formatMoney(v.analytics.averageMonthlyMinor, currency, { locale, trimZeroFraction: true })}.`
                  : `Income over the last ${v.series.length} months.`
              }
              data={v.series.map((m) => ({ month: m.label, income: m.incomeMinor }))}
              xKey="month"
              series={[{ key: "income", label: "Income", color: 1 }]}
              legendTotals={{ income: chartTotal }}
              currency={currency}
              locale={locale}
            />
          </Panel>

          <div className="grid gap-6 lg:grid-cols-2">
            <Panel title="Pay history" description="Changes in what each scheduled source paid">
              <PayHistory rows={v.sources.filter((r) => r.source.frequency !== "irregular")} currency={currency} locale={locale} />
            </Panel>
            <Panel title="Recent income">
              <TransactionList
                transactions={v.recent}
                categories={w.categories}
                currency={currency}
                locale={locale}
                dateFormat={dateFormat}
                accountNames={new Map(w.accounts.map((a) => [a.id, a.name]))}
                emptyText="No income recorded yet."
              />
            </Panel>
          </div>
        </div>
      )}
    </>
  );
}

function PayHistory({ rows, currency, locale }: { rows: ReturnType<typeof incomeView>["sources"]; currency: string; locale: string }) {
  const withPay = rows.filter((r) => r.payments.length > 0);
  if (withPay.length === 0)
    return (
      <p className="py-6 text-center text-sm text-muted-foreground">Pay history appears once you record pay from a scheduled source.</p>
    );
  return (
    <div className="flex flex-col gap-5">
      {withPay.map((r) => {
        const latest = r.payments.at(-1)!;
        return (
          <div key={r.source.id}>
            <div className="flex items-baseline justify-between gap-2">
              <p className="text-sm font-semibold">{r.source.name}</p>
              <p className="text-xs text-muted-foreground">
                {r.payments.length} month{r.payments.length === 1 ? "" : "s"} recorded · now{" "}
                <Money minor={latest.amountMinor} currency={currency} locale={locale} trim />
              </p>
            </div>
            {r.changes.length === 0 ? (
              <p className="mt-1 text-xs text-muted-foreground">No change in the amount paid.</p>
            ) : (
              <ul className="mt-2 flex flex-col gap-1.5">
                {r.changes.map((c) => (
                  <li key={c.date} className="flex items-center gap-2 text-sm">
                    <TrendingUp
                      className={c.toMinor >= c.fromMinor ? "size-4 text-income" : "size-4 rotate-180 text-expense"}
                      aria-hidden
                    />
                    <span className="w-20 shrink-0 text-xs text-muted-foreground">
                      {monthName(dateParts(c.date).month, "short")} {dateParts(c.date).year}
                    </span>
                    <span className="tabular">
                      <Money minor={c.fromMinor} currency={currency} locale={locale} trim /> →{" "}
                      <Money minor={c.toMinor} currency={currency} locale={locale} trim />
                    </span>
                    <span className="ml-auto text-xs font-medium">{formatRatio(c.change, 1, "always")}</span>
                  </li>
                ))}
              </ul>
            )}
          </div>
        );
      })}
    </div>
  );
}
