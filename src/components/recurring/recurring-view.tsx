import { AlertTriangle, CalendarClock } from "lucide-react";
import { AddButton } from "@/components/dashboard/add-button";
import { PageHeader, Panel } from "@/components/shared/panel";
import { EmptyState } from "@/components/shared/empty-state";
import { Money } from "@/components/shared/money";
import { Stat } from "@/components/shared/stat";
import { type StatusTone, StatusBadge } from "@/components/shared/status-badge";
import { dateParts, formatDate, monthName } from "@/lib/finance/dates";
import { cn } from "@/lib/utils";
import { COMMITMENT_KIND_LABELS } from "@/lib/validation/setup";
import type { RecurringRule } from "@/lib/data/rows";
import { type DuePayment, patternPanel, recurringView } from "@/lib/views/recurring";
import { accountOptions, categoryOptions } from "@/lib/workspace/prefs";
import type { Workspace } from "@/lib/workspace/types";
import { PatternSuggestions } from "./pattern-suggestions";
import { DuePaymentActions, RuleActions } from "./recurring-actions";

function dueBadge(d: DuePayment): { tone: StatusTone; text: string } {
  if (d.status === "overdue") return { tone: "negative", text: `Overdue by ${-d.daysUntil} day${d.daysUntil === -1 ? "" : "s"}` };
  if (d.daysUntil === 0) return { tone: "warning", text: "Due today" };
  if (d.status === "due-soon") return { tone: "warning", text: `Due in ${d.daysUntil} day${d.daysUntil === 1 ? "" : "s"}` };
  return { tone: "neutral", text: `In ${d.daysUntil} days` };
}

const RULE_STATUS: Record<"active" | "paused" | "cancelled", { tone: StatusTone; text: string }> = {
  active: { tone: "positive", text: "Active" },
  paused: { tone: "muted", text: "Paused" },
  cancelled: { tone: "muted", text: "Ended" },
};

/** "Custom" reads better than "Other" for a commitment the user named themselves. */
export function kindLabel(kind: RecurringRule["kind"]): string {
  return kind === "other" ? "Custom" : COMMITMENT_KIND_LABELS[kind];
}

export function RecurringView({ workspace: w }: { workspace: Workspace }) {
  const { currency, locale, dateFormat } = w.settings;
  const v = recurringView(w);
  const accounts = accountOptions(w).filter((a) => a.isActive);
  const categories = categoryOptions(w, "expense");
  const monthLabel = monthName(dateParts(v.today).month);
  const patterns = patternPanel(w);
  const found = (
    <Panel
      title="Repeating payments we found"
      description="Found by fixed rules from your transactions. Not AI. Add one to remind you and include it in your forecast."
      bodyClassName="px-0 pb-1"
    >
      <PatternSuggestions
        suggestions={patterns.suggestions}
        hasHistory={patterns.hasHistory}
        userKey={patterns.userKey}
        currency={currency}
        locale={locale}
        dateFormat={dateFormat}
      />
    </Panel>
  );

  return (
    <>
      <PageHeader
        title="Bills & recurring"
        description="Scheduled payments are reminders. Nothing counts as paid until you confirm it."
        actions={<AddButton kind="commitment" label="Add commitment" variant="default" />}
      />

      {w.rules.length === 0 ? (
        <div className="flex flex-col gap-6">
          <EmptyState
            icon={CalendarClock}
            title="Add your regular payments"
            action={<AddButton kind="commitment" label="Add commitment" variant="default" />}
          >
            Rent, family support, bills, EMIs and subscriptions. FinSight reminds you before each one is due and keeps them in your
            forecast.
          </EmptyState>
          {found}
        </div>
      ) : (
        <div className="flex flex-col gap-6">
          <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
            <Stat
              label="Commitments per month"
              minor={v.monthlyTotalMinor}
              currency={currency}
              locale={locale}
              hint={`${v.monthlyLines.length} active commitment${v.monthlyLines.length === 1 ? "" : "s"}`}
              slip={{
                title: "Commitments per month",
                formula: "Each active commitment converted to a monthly amount, then added",
                lines: [
                  ...v.monthlyLines.map((l, i) => ({ op: (i === 0 ? "" : "+") as "" | "+", label: l.label, minor: l.minor })),
                  { op: "=", label: "Per month", minor: v.monthlyTotalMinor },
                ],
                basis: [
                  "Quarterly ÷ 3, yearly ÷ 12, every n days × 365 ÷ (12 × n), twice a month × 2; rounded to the paisa.",
                  "Paused and ended commitments are left out.",
                ],
              }}
            />
            <Stat
              label={`Paid in ${monthLabel}`}
              minor={v.paidThisMonthMinor}
              currency={currency}
              locale={locale}
              hint="Payments you confirmed this month"
            />
            <Stat
              label={`Still due in ${monthLabel}`}
              minor={v.leftThisMonthMinor}
              currency={currency}
              locale={locale}
              hint="Including anything overdue"
              tone={v.leftThisMonthMinor > 0 ? "expense" : "default"}
            />
            <Stat
              label="Overdue"
              text={String(v.overdue.length)}
              currency={currency}
              locale={locale}
              hint={v.overdue.length > 0 ? "Mark them paid or skip them" : "Nothing overdue"}
            />
          </div>

          {v.overdue.length > 0 && (
            <div role="status" className="flex items-start gap-3 rounded-xl border border-expense/30 bg-expense-soft px-4 py-3 text-sm">
              <AlertTriangle className="mt-0.5 size-4 shrink-0 text-expense" aria-hidden />
              <p>
                {v.overdue.length === 1 ? `${v.overdue[0]!.rule.title} is overdue.` : `${v.overdue.length} payments are overdue.`} If you
                already paid, mark it paid so your balances and forecast stay right.
              </p>
            </div>
          )}

          <Panel title="Coming up" description="Next 45 days" bodyClassName="px-0 pb-1">
            {v.due.length === 0 ? (
              <p className="px-5 pb-4 text-sm text-muted-foreground">Nothing due in the next 45 days.</p>
            ) : (
              <ul className="divide-y divide-rule border-t border-rule">
                {v.due.map((d) => {
                  const badge = dueBadge(d);
                  return (
                    <li
                      key={`${d.rule.id}:${d.date}`}
                      className={cn("flex flex-wrap items-center gap-3 px-5 py-3", d.status === "overdue" && "bg-expense-soft/40")}
                    >
                      <div className="w-14 shrink-0 text-center">
                        <p className="text-[11px] font-medium text-muted-foreground uppercase">
                          {monthName(dateParts(d.date).month, "short")}
                        </p>
                        <p className="font-heading text-xl leading-none">{dateParts(d.date).day}</p>
                      </div>
                      <div className="min-w-0 flex-1">
                        <p className="truncate text-sm font-semibold">{d.rule.title}</p>
                        <p className="text-xs text-muted-foreground">
                          {kindLabel(d.rule.kind)}
                          {d.rule.accountId ? ` · ${w.accounts.find((a) => a.id === d.rule.accountId)?.name ?? ""}` : ""}
                        </p>
                      </div>
                      <StatusBadge tone={badge.tone}>{badge.text}</StatusBadge>
                      <Money minor={d.amountMinor} currency={currency} locale={locale} className="w-24 text-right text-sm font-semibold" />
                      {d.actionable ? (
                        <DuePaymentActions rule={d.rule} date={d.date} accounts={accounts} />
                      ) : (
                        <span className="w-[6.5rem] text-right text-xs text-muted-foreground">After the one before</span>
                      )}
                    </li>
                  );
                })}
              </ul>
            )}
          </Panel>

          {found}

          <div className="grid gap-6 lg:grid-cols-5">
            <Panel title="All commitments" className="lg:col-span-3" bodyClassName="px-0 pb-1">
              <ul className="divide-y divide-rule border-t border-rule">
                {v.rules.map((r) => {
                  const s = RULE_STATUS[r.rule.status];
                  return (
                    <li key={r.rule.id} className={cn("flex items-center gap-3 px-5 py-3", r.rule.status !== "active" && "opacity-75")}>
                      <div className="min-w-0 flex-1">
                        <p className="truncate text-sm font-semibold">{r.rule.title}</p>
                        <p className="truncate text-xs text-muted-foreground">
                          {kindLabel(r.rule.kind)} · {r.schedule}
                          {r.rule.status === "active" ? ` · next ${formatDate(r.rule.nextDueDate, dateFormat)}` : ""}
                          {r.lastPaid ? ` · last paid ${formatDate(r.lastPaid.date, dateFormat)}` : ""}
                        </p>
                      </div>
                      <StatusBadge tone={s.tone} className="hidden sm:inline-flex">
                        {s.text}
                      </StatusBadge>
                      <div className="text-right">
                        <Money minor={r.rule.amountMinor} currency={currency} locale={locale} trim className="text-sm font-semibold" />
                        {r.rule.frequency !== "monthly" && r.monthlyMinor > 0 && (
                          <p className="text-xs text-muted-foreground">
                            <Money minor={r.monthlyMinor} currency={currency} locale={locale} trim /> a month
                          </p>
                        )}
                      </div>
                      <RuleActions rule={r.rule} accounts={accounts} categories={categories} />
                    </li>
                  );
                })}
              </ul>
            </Panel>

            <Panel title="Recently settled" className="lg:col-span-2">
              {v.history.length === 0 ? (
                <p className="py-6 text-center text-sm text-muted-foreground">Payments you mark paid or skip appear here.</p>
              ) : (
                <ul className="divide-y divide-rule">
                  {v.history.map((h) => (
                    <li key={h.occurrence.id} className="flex items-center gap-3 py-2.5">
                      <div className="min-w-0 flex-1">
                        <p className="truncate text-sm font-medium">{h.title}</p>
                        <p className="text-xs text-muted-foreground">Due {formatDate(h.occurrence.date, dateFormat)}</p>
                      </div>
                      {h.occurrence.status === "skipped" ? (
                        <StatusBadge tone="muted">Skipped</StatusBadge>
                      ) : h.paidMinor !== null ? (
                        <Money minor={h.paidMinor} currency={currency} locale={locale} className="text-sm font-semibold" />
                      ) : (
                        <StatusBadge tone="positive">Paid</StatusBadge>
                      )}
                    </li>
                  ))}
                </ul>
              )}
            </Panel>
          </div>
        </div>
      )}
    </>
  );
}
