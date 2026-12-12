import { LineChart, ShieldCheck } from "lucide-react";
import Link from "next/link";
import { AddButton } from "@/components/dashboard/add-button";
import { PageHeader, Panel } from "@/components/shared/panel";
import { EmptyState } from "@/components/shared/empty-state";
import { Money } from "@/components/shared/money";
import { ProgressBar } from "@/components/shared/progress-bar";
import { CalcSlipPopover } from "@/components/shared/calc-slip";
import { StatusBadge } from "@/components/shared/status-badge";
import { FORECAST_HORIZONS, type ForecastHorizon } from "@/lib/calculations/forecast";
import { formatBasisPoints } from "@/lib/finance/ratio";
import { cn } from "@/lib/utils";
import { emergencyFor, forecastSetup } from "@/lib/views/forecast";
import { appHref, type Workspace } from "@/lib/workspace/types";
import { ForecastExplorer } from "./forecast-explorer";

export function ForecastView({ workspace: w, horizon }: { workspace: Workspace; horizon: ForecastHorizon }) {
  const { locale, dateFormat, currency } = w.settings;
  const setup = forecastSetup(w);

  return (
    <>
      <PageHeader
        title="Forecast"
        description="A projection of your cash from your recorded pay, commitments and recent spending. It is an estimate, not financial advice."
        actions={
          <nav aria-label="Forecast length" className="flex gap-1 rounded-lg border bg-card p-1">
            {FORECAST_HORIZONS.map((d) => (
              <Link
                key={d}
                href={appHref(w.mode, `/forecast?days=${d}`)}
                aria-current={d === horizon ? "page" : undefined}
                scroll={false}
                className={cn(
                  "rounded-md px-3 py-1.5 text-[13px] font-medium",
                  d === horizon ? "bg-primary text-primary-foreground" : "text-muted-foreground hover:bg-muted hover:text-foreground",
                )}
              >
                {d} days
              </Link>
            ))}
          </nav>
        }
      />
      {setup.empty ? (
        <EmptyState
          icon={LineChart}
          title="Add an account to see a forecast"
          action={<AddButton kind="account" label="Add account" variant="default" />}
        >
          The forecast starts from the cash in your accounts today, then adds your pay and subtracts your commitments and everyday spending.
        </EmptyState>
      ) : (
        <div className="flex flex-col gap-6">
          <ForecastExplorer setup={setup} horizon={horizon} locale={locale} dateFormat={dateFormat} />
          <EmergencyFund workspace={w} currency={currency} locale={locale} />
        </div>
      )}
    </>
  );
}

function EmergencyFund({ workspace: w, currency, locale }: { workspace: Workspace; currency: string; locale: string }) {
  const e = emergencyFor(w);
  const months = e.coverage.available ? e.coverage.basisPoints : null;
  const targetBp = e.targetMonths * 10_000;
  const reached = months !== null && months >= targetBp;

  return (
    <Panel
      title="Emergency fund"
      description={`How many months of spending your cash would cover. A common aim is ${e.targetMonths} months.`}
      action={
        <CalcSlipPopover
          currency={currency}
          locale={locale}
          slip={{
            title: "Months of spending covered",
            formula: "Cash in bank, cash and wallet accounts ÷ average monthly spending",
            lines: [
              { op: "", label: "Cash today", minor: e.liquidMinor },
              {
                op: "÷",
                label: `Average monthly spending (${e.monthsUsed} month${e.monthsUsed === 1 ? "" : "s"})`,
                minor: e.monthlyEssentialMinor,
              },
              { op: "=", label: "Months covered", text: months !== null ? formatBasisPoints(months).replace("%", "") : "—" },
            ],
            basis: [
              "Spending is posted expenses minus refunds over the last six complete months that have any spending.",
              "Investments and money owed on cards are not counted.",
            ],
          }}
        />
      }
    >
      {months === null ? (
        <p className="text-sm text-muted-foreground">Record a month of spending to see how long your cash would last.</p>
      ) : (
        <div className="flex flex-col gap-4 md:flex-row md:items-center md:gap-8">
          <div className="flex items-center gap-3">
            <span className="grid size-11 shrink-0 place-items-center rounded-full bg-savings-soft text-savings">
              <ShieldCheck className="size-5" aria-hidden />
            </span>
            <div>
              <p className="text-[1.5rem] leading-none font-semibold tracking-tight">
                <span className="figure">{(months / 10_000).toFixed(1)}</span>{" "}
                <span className="text-base font-normal text-muted-foreground">months</span>
              </p>
              <p className="mt-1 text-xs text-muted-foreground">
                of <Money minor={e.monthlyEssentialMinor} currency={currency} locale={locale} trim /> average monthly spending
              </p>
            </div>
          </div>
          <div className="flex-1">
            <ProgressBar
              bp={Math.min(Math.round((months / targetBp) * 10_000), 10_000)}
              tone={reached ? "savings" : "warning"}
              label={`${(months / 10_000).toFixed(1)} of ${e.targetMonths} months covered`}
            />
            <div className="mt-2 flex flex-wrap items-center justify-between gap-2 text-sm">
              {reached ? (
                <StatusBadge tone="positive">{e.targetMonths}-month aim reached</StatusBadge>
              ) : (
                <span>
                  <Money minor={e.gapMinor} currency={currency} locale={locale} trim className="font-semibold" /> more to reach{" "}
                  {e.targetMonths} months (
                  <Money minor={e.targetMinor} currency={currency} locale={locale} trim />)
                </span>
              )}
            </div>
          </div>
        </div>
      )}
    </Panel>
  );
}
