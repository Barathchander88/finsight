import { Sparkles } from "lucide-react";
import { HealthSummary } from "@/components/intelligence/health-summary";
import { SafeToSpendHero } from "@/components/intelligence/safe-to-spend-hero";
import { formatDate, dateParts } from "@/lib/finance/dates";
import type { OverviewDecisions } from "@/lib/intelligence";
import { ordinal } from "@/lib/finance/schedules";
import type { OverviewData } from "@/lib/overview/build-overview";
import { AccountsPanel } from "./accounts-panel";
import { AddButton } from "./add-button";
import { GoalsPanel } from "./goals-panel";
import { KpiCard } from "./kpi-card";
import { MoneyCalendar } from "./money-calendar";
import { MonthPlanPanel } from "./month-plan-panel";
import { NetWorthPanel } from "./net-worth-panel";
import { OverviewSection, SectionLink } from "./overview-section";
import { PageHeader } from "./panel";
import { SetupChecklist } from "./setup-checklist";
import type { OverviewExtras } from "@/lib/views/overview";
import { appHref, type Workspace } from "@/lib/workspace/types";
import {
  BillsThisWeekSection,
  BudgetsSection,
  HoldingsSections,
  ObservationsSection,
  PassbookSection,
  TrendsSections,
} from "./overview-widgets";

function greeting(hour: number) {
  if (hour < 5) return "Good evening";
  if (hour < 12) return "Good morning";
  if (hour < 17) return "Good afternoon";
  return "Good evening";
}

/**
 * The Overview dashboard. Every figure comes from `data`, which the
 * calculation engine built from stored records; this component only lays it out.
 */
export function OverviewView({
  data,
  name,
  locale,
  hour,
  welcome = false,
  workspace,
  extras,
  decisions,
}: {
  data: OverviewData;
  name: string | null;
  locale: string;
  /** Hour of day in the user's timezone, for the greeting. */
  hour: number;
  welcome?: boolean;
  /** Charts and widgets from the full workspace. */
  workspace?: Workspace;
  extras?: OverviewExtras;
  /** Safe to spend and money health (ported from LifeOps). */
  decisions?: OverviewDecisions;
}) {
  const { currency, today } = data;
  const first = name?.trim().split(/\s+/)[0];
  const netWorthKpi = data.kpis.find((k) => k.key === "netWorth")!;
  const setupDone =
    data.counts.accounts > 0 &&
    data.counts.incomeSources > 0 &&
    data.counts.commitments > 0 &&
    data.counts.goals > 0 &&
    data.counts.postedEntries > 0;
  const { day } = dateParts(today);

  const href = (path: string) => (workspace ? appHref(workspace.mode, path) : path);
  const ready = data.counts.accounts > 0;
  const full = Boolean(workspace && extras && ready);

  return (
    <div className="space-y-6">
      <PageHeader
        title={first ? `${greeting(hour)}, ${first}` : greeting(hour)}
        description={
          <>
            {data.period.label}: {formatDate(data.period.start)} to {formatDate(data.period.end)}. Compared with {data.comparison.label}.
          </>
        }
      />

      {welcome && (
        <div role="status" className="flex items-start gap-3 rounded-[12px] border border-income/30 bg-income-soft px-4 py-3 text-sm">
          <Sparkles className="mt-0.5 size-4 shrink-0 text-income" aria-hidden />
          <p>
            <span className="font-medium">You&apos;re set up.</span> Every figure below is calculated from what you entered. Select the
            calculator icon on any figure to see exactly how.
          </p>
        </div>
      )}

      {!ready ? (
        <section className="guilloche rounded-[20px] bg-lavender-soft px-6 py-10 text-center md:py-14">
          <h2 className="font-heading text-2xl font-semibold">Start with what you have today</h2>
          <p className="mx-auto mt-2 max-w-md text-sm text-foreground/75">
            Add your bank accounts, cash and cards with their current balances. FinSight works out what is safe to spend, your net worth and
            what&apos;s coming up.
          </p>
          <div className="mt-6 flex flex-wrap justify-center gap-2">
            <AddButton kind="account" label="Add an account" variant="default" />
            <AddButton kind="income" label="Add income" variant="outline" />
          </div>
        </section>
      ) : (
        decisions && <SafeToSpendHero safe={decisions.safe} currency={currency} locale={locale} affordHref={href("/afford")} />
      )}

      {/*
        Phone: one column in the design's order (hero, health, passbook, bills, budgets, goals, then the rest).
        Desktop: two columns; the column wrappers become flex columns and keep source order.
      */}
      <div className="flex flex-col gap-6 lg:grid lg:grid-cols-[minmax(0,1.45fr)_minmax(0,1fr)] lg:items-start lg:gap-x-10">
        <div className="contents lg:flex lg:min-w-0 lg:flex-col lg:gap-6">
          {full && <PassbookSection workspace={workspace!} recent={extras!.recent} className="order-2 lg:order-none" />}
          {full && decisions && (
            <OverviewSection
              id="money-health"
              title="Money health"
              description="Six factors from your records, scored 0–100"
              action={<SectionLink href={href("/health")}>See all factors</SectionLink>}
              className="order-1 lg:order-none"
            >
              <HealthSummary health={decisions.health} currency={currency} locale={locale} />
            </OverviewSection>
          )}

          <OverviewSection
            id="figures"
            title={`${data.period.label} in figures`}
            description={`Compared with ${data.comparison.label}`}
            className="order-7 lg:order-none"
          >
            <div className="grid grid-cols-2 gap-px overflow-hidden rounded-[12px] bg-rule shadow-[0_0_0_1px_var(--rule)] sm:grid-cols-3">
              {data.kpis.map((kpi) => (
                <KpiCard
                  key={kpi.key}
                  kpi={kpi}
                  currency={currency}
                  locale={locale}
                  className="min-h-[7.5rem] rounded-none border-0 bg-card shadow-none"
                />
              ))}
            </div>
          </OverviewSection>

          {ready && (
            <NetWorthPanel
              worth={data.netWorth}
              slip={data.netWorthSlip}
              kpi={netWorthKpi}
              today={today}
              currency={currency}
              locale={locale}
              className="order-9 lg:order-none"
            />
          )}
          {full && (
            <TrendsSections workspace={workspace!} extras={extras!} periodLabel={data.period.label} className="order-10 lg:order-none" />
          )}
          {full && <ObservationsSection extras={extras!} className="order-11 lg:order-none" />}

          <OverviewSection
            id="calendar"
            title="Money calendar"
            description={`Scheduled pay and commitments for the next 30 days, from the ${ordinal(day)}`}
            className="order-12 lg:order-none"
          >
            <MoneyCalendar plan={data.upcoming} today={today} currency={currency} locale={locale} />
          </OverviewSection>
        </div>

        <div className="contents lg:flex lg:min-w-0 lg:flex-col lg:gap-6">
          {setupDone ? null : (
            <div className="order-0 lg:order-none">
              <SetupChecklist counts={data.counts} />
            </div>
          )}
          {full && <BillsThisWeekSection workspace={workspace!} upcoming={data.upcoming} today={today} className="order-3 lg:order-none" />}
          {full && <BudgetsSection workspace={workspace!} extras={extras!} className="order-4 lg:order-none" />}
          <GoalsPanel goals={data.goals} currency={currency} locale={locale} className="order-5 lg:order-none" />
          {ready && (
            <MonthPlanPanel
              plan={data.restOfMonth}
              monthEnd={data.monthEnd}
              upcoming={data.upcoming}
              slip={data.restOfMonthSlip}
              today={today}
              currency={currency}
              locale={locale}
              className="order-8 lg:order-none"
            />
          )}
          <AccountsPanel accounts={data.accounts} currency={currency} locale={locale} className="order-[13] lg:order-none" />
          {full && <HoldingsSections workspace={workspace!} extras={extras!} className="order-[14] lg:order-none" />}
        </div>
      </div>
    </div>
  );
}
