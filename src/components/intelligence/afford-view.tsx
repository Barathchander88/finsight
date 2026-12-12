import { CircleAlert, CircleCheck, Clock, Landmark, Scale } from "lucide-react";
import Link from "next/link";
import { PageHeader } from "@/components/dashboard/panel";
import { CalcSlipPopover } from "@/components/shared/calc-slip";
import { EmptyState } from "@/components/shared/empty-state";
import { Money } from "@/components/shared/money";
import { formatDate, formatDayMonth } from "@/lib/finance/dates";
import { formatBasisPoints } from "@/lib/finance/ratio";
import { type AffordQuery, type Affordability, checkAffordability } from "@/lib/intelligence/affordability";
import { cn } from "@/lib/utils";
import { categoryOptions } from "@/lib/workspace/prefs";
import { appHref, type Workspace } from "@/lib/workspace/types";
import { AddButton } from "@/components/dashboard/add-button";
import { AffordForm } from "./afford-form";
import { ComputedNote } from "./safe-to-spend-hero";

const VERDICT = {
  yes: { Icon: CircleCheck, text: "text-income", label: "Yes" },
  wait: { Icon: Clock, text: "text-warning", label: "Wait" },
  no: { Icon: CircleAlert, text: "text-expense", label: "Not now" },
} as const;

/** /afford: the question and, once asked, the answer with its arithmetic. */
export function AffordView({ workspace: w, query }: { workspace: Workspace; query: AffordQuery }) {
  const { today } = w.settings;
  const result = query.input && w.accounts.length > 0 ? checkAffordability(w, query.input) : null;

  return (
    <div className="space-y-8">
      <PageHeader
        title="Can I afford it?"
        description="Checks a purchase against the same forecast as the Forecast page, after your bills, this month's goal top-ups and a safety buffer."
      />

      {w.accounts.length === 0 ? (
        <EmptyState
          icon={Landmark}
          title="Add an account first"
          action={<AddButton kind="account" label="Add an account" variant="default" />}
        >
          The answer starts from the cash in your bank, cash and wallet accounts.
        </EmptyState>
      ) : (
        <div className="grid items-start gap-8 lg:grid-cols-[minmax(0,1fr)_minmax(0,1.2fr)]">
          <section aria-labelledby="afford-question" className="rounded-[12px] bg-card p-5 shadow-[0_0_0_1px_var(--card-edge)]">
            <h2 id="afford-question" className="mb-4 text-[17px] font-semibold">
              The purchase
            </h2>
            <AffordForm today={today} defaults={query.values} serverErrors={query.errors} categories={categoryOptions(w, "expense")} />
            <ComputedNote className="mt-4" />
          </section>
          {result ? (
            <AffordResult result={result} workspace={w} />
          ) : (
            <EmptyState icon={Scale} title="Ask about a purchase">
              Enter an amount and, if you like, a date up to 60 days ahead. You&apos;ll get Yes, Wait until a safer date, or Not now, with
              the figures behind it.
            </EmptyState>
          )}
        </div>
      )}
    </div>
  );
}

function AffordResult({ result: r, workspace: w }: { result: Affordability; workspace: Workspace }) {
  const { currency, locale } = w.settings;
  const v = VERDICT[r.verdict];
  const when = r.input.date === w.settings.today ? "today" : `on ${formatDate(r.input.date)}`;

  return (
    <section aria-labelledby="afford-answer" aria-live="polite" className="min-w-0 space-y-6">
      <div
        className={cn(
          "rounded-[20px] px-5 py-6 sm:px-7",
          r.verdict === "yes" ? "guilloche bg-lavender-soft" : "bg-card shadow-[0_0_0_1px_var(--card-edge)]",
        )}
      >
        <div className="flex items-start justify-between gap-3">
          <p className="text-[13px] text-muted-foreground">
            <Money minor={r.input.amountMinor} currency={currency} locale={locale} trim className="font-medium text-foreground" /> for{" "}
            {r.label} {when}
            {r.categoryName ? ` · ${r.categoryName}` : ""}
          </p>
          <CalcSlipPopover slip={r.slip} currency={currency} locale={locale} label="How this answer is calculated" />
        </div>
        <h2 id="afford-answer" className={cn("mt-2 flex items-center gap-2 text-[1.9rem] leading-tight font-semibold", v.text)}>
          <v.Icon className="size-7 shrink-0" aria-hidden />
          <span>{r.headline}</span>
        </h2>

        <dl className="mt-5 grid gap-px overflow-hidden rounded-[12px] bg-rule text-sm sm:grid-cols-2">
          <div className="bg-card px-4 py-3">
            <dt className="text-[13px] text-muted-foreground">
              Lowest balance, {formatDayMonth(r.input.date)}–{formatDayMonth(r.windowEnd)}
            </dt>
            <dd className="mt-1 flex flex-wrap items-baseline gap-x-2">
              <Money minor={r.before.minor} currency={currency} locale={locale} trim className="text-muted-foreground" />
              <span aria-hidden>→</span>
              <span className="sr-only">becomes</span>
              <Money minor={r.after.minor} currency={currency} locale={locale} trim tone="auto" className="text-[17px] font-semibold" />
              <span className="text-[12px] text-muted-foreground">on {formatDayMonth(r.after.date)}</span>
            </dd>
          </div>
          <div className="bg-card px-4 py-3">
            <dt className="text-[13px] text-muted-foreground">Room above your buffer</dt>
            <dd className="mt-1 flex flex-wrap items-baseline gap-x-2">
              <Money minor={r.headroomBeforeMinor} currency={currency} locale={locale} trim className="text-muted-foreground" />
              <span aria-hidden>→</span>
              <span className="sr-only">becomes</span>
              <Money
                minor={r.headroomAfterMinor}
                currency={currency}
                locale={locale}
                trim
                tone="auto"
                className="text-[17px] font-semibold"
              />
            </dd>
          </div>
          <div className="bg-card px-4 py-3">
            <dt className="text-[13px] text-muted-foreground">Safety buffer kept back</dt>
            <dd className="mt-1">
              <Money minor={r.buffer.minor} currency={currency} locale={locale} trim className="font-medium" />
            </dd>
          </div>
          <div className="bg-card px-4 py-3">
            <dt className="text-[13px] text-muted-foreground">Most that fits {when}</dt>
            <dd className="mt-1">
              <Money minor={r.maxOnDateMinor} currency={currency} locale={locale} trim className="font-medium" />
            </dd>
          </div>
        </dl>
      </div>

      <div>
        <h3 className="text-[17px] font-semibold">What to do</h3>
        <ul className="mt-2 divide-y divide-rule border-y border-rule">
          {r.actions.map((a) => (
            <li key={a} className="py-2.5 text-sm">
              {a}
            </li>
          ))}
        </ul>
      </div>

      {r.budgets.length > 0 && (
        <div>
          <h3 className="text-[17px] font-semibold">Budgets it would count against</h3>
          <ul className="mt-2 divide-y divide-rule border-y border-rule">
            {r.budgets.map((b) => (
              <li key={b.budgetId} className="flex items-baseline justify-between gap-3 py-2.5 text-sm">
                <span className="min-w-0 truncate">{b.name}</span>
                <span className={cn("shrink-0", b.over && "font-medium text-warning")}>
                  <Money minor={b.afterMinor} currency={currency} locale={locale} trim /> of{" "}
                  <Money minor={b.availableMinor} currency={currency} locale={locale} trim />
                  {b.utilisationBp !== null && ` · ${formatBasisPoints(b.utilisationBp, 0)}`}
                  {b.over && " (over)"}
                </span>
              </li>
            ))}
          </ul>
          <p className="mt-1 text-xs text-muted-foreground">Budgets are plans: they inform the answer but never change it.</p>
        </div>
      )}

      {r.events.length > 0 && (
        <div>
          <h3 className="text-[17px] font-semibold">Scheduled until {formatDayMonth(r.windowEnd)}</h3>
          <table className="mt-2 w-full border-y border-rule text-sm">
            <caption className="sr-only">Scheduled pay, commitments and this purchase</caption>
            <tbody>
              {r.events.map((e, i) => (
                <tr key={`${e.date}-${e.label}-${i}`} className="border-b border-rule last:border-0">
                  <td className="figure w-16 py-2 text-muted-foreground">{formatDayMonth(e.date)}</td>
                  <td className="py-2">
                    {e.kind === "one-off" ? <span className="font-medium">{e.label} (this purchase)</span> : e.label}
                  </td>
                  <td className="py-2 text-right whitespace-nowrap">
                    <Money
                      minor={e.kind === "income" ? e.amountMinor : -e.amountMinor}
                      currency={currency}
                      locale={locale}
                      trim
                      signDisplay="always"
                      tone={e.kind === "income" ? "income" : "default"}
                    />
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}

      <details className="rounded-[12px] bg-card px-4 py-3 text-sm shadow-[0_0_0_1px_var(--card-edge)]">
        <summary className="min-h-8 cursor-pointer font-medium">Assumptions</summary>
        <ul className="mt-2 list-disc space-y-1 pl-5 text-[13px] text-muted-foreground">
          {r.assumptions.map((a) => (
            <li key={a}>{a}</li>
          ))}
          <li>{r.buffer.note}</li>
        </ul>
        <p className="mt-2 text-[13px]">
          <Link className="text-lavender underline-offset-4 hover:underline" href={appHref(w.mode, "/forecast")}>
            Open the Forecast
          </Link>{" "}
          to try other what-ifs.
        </p>
      </details>
    </section>
  );
}
