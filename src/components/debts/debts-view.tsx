import { HandCoins } from "lucide-react";
import Link from "next/link";
import { PageHeader, Panel } from "@/components/shared/panel";
import { EmptyState } from "@/components/shared/empty-state";
import { Money } from "@/components/shared/money";
import { ProgressBar } from "@/components/shared/progress-bar";
import { Stat } from "@/components/shared/stat";
import { StatusBadge, type StatusTone } from "@/components/shared/status-badge";
import type { DebtRow } from "@/lib/calculations/debts";
import { type IsoDate, formatDate, relativeDays } from "@/lib/finance/dates";
import { formatBasisPoints, formatRatio } from "@/lib/finance/ratio";
import { LIABILITY_TYPE_LABELS } from "@/lib/validation/debts";
import { type DebtsView as DebtsData, debtsView } from "@/lib/views/debts";
import { accountOptions, categoryOptions } from "@/lib/workspace/prefs";
import { appHref, type Workspace } from "@/lib/workspace/types";
import { AddDebtButton, DebtActions } from "./debt-actions";

/** 4200 → "42%", 1050 → "10.50%". */
function rate(bp: number): string {
  return formatBasisPoints(bp, bp % 100 === 0 ? 0 : 2);
}

function dueBadge(row: DebtRow, today: IsoDate): { tone: StatusTone; text: string } | null {
  if (row.outstandingMinor <= 0) return { tone: "positive", text: "Paid off" };
  if (row.daysUntilDue === null || !row.nextDueDate) return null;
  if (row.daysUntilDue < 0) return { tone: "negative", text: `Due date passed ${relativeDays(row.nextDueDate, today)}` };
  if (row.daysUntilDue <= 7) return { tone: "warning", text: `Due ${relativeDays(row.nextDueDate, today)}` };
  return { tone: "neutral", text: `Due ${relativeDays(row.nextDueDate, today)}` };
}

export function DebtsView({ workspace: w }: { workspace: Workspace }) {
  const { currency, locale } = w.settings;
  const v = debtsView(w);
  const s = v.summary;
  const accounts = accountOptions(w, { includeArchived: true });
  const chargeCategories = categoryOptions(w, "expense");
  const open = s.rows.filter((r) => r.outstandingMinor > 0);
  const closed = s.rows.filter((r) => r.outstandingMinor <= 0);

  return (
    <>
      <PageHeader
        title="Debts"
        description="What you owe, what it costs each month, and how much is repaid. Principal repaid isn't spending; interest and fees are."
        actions={<AddDebtButton accounts={accounts} />}
      />

      {s.rows.length === 0 ? (
        <EmptyState icon={HandCoins} title="No debts recorded" action={<AddDebtButton accounts={accounts} variant="outline" />}>
          Add loans, EMIs and money owed to people to see your monthly obligation and progress. Credit-card balances already show under
          Accounts.
        </EmptyState>
      ) : (
        <div className="flex flex-col gap-6">
          <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
            <Stat
              label="Outstanding"
              minor={s.outstandingMinor}
              currency={currency}
              locale={locale}
              tone={s.outstandingMinor > 0 ? "expense" : "default"}
              slip={{
                title: "Outstanding",
                formula: "Sum of what's left on each debt",
                lines: s.rows.map((r, i) => ({
                  op: i === 0 ? "" : "+",
                  label: r.outstandingSource === "card-ledger" ? `${r.name} (card balance)` : r.name,
                  minor: r.outstandingMinor,
                })),
                basis: [
                  "Card-linked debts use the card account's balance from its entries, so they are counted once.",
                  "Other debts use the amount you entered, lowered by recorded payments.",
                ],
              }}
            />
            <Stat
              label="Monthly obligation"
              minor={s.monthlyObligationMinor}
              currency={currency}
              locale={locale}
              hint={
                s.withoutObligation > 0
                  ? `${s.withoutObligation} debt(s) have no EMI or minimum due`
                  : "EMIs, or minimum due where there's no EMI"
              }
              slip={{
                title: "Monthly obligation",
                formula: "For each debt: the EMI, otherwise the minimum due",
                lines: s.rows
                  .filter((r) => r.monthlyObligationMinor !== null)
                  .map((r, i) => ({
                    op: i === 0 ? "" : "+",
                    label: `${r.name} · ${r.obligationBasis === "emi" ? "EMI" : "minimum due"}`,
                    minor: r.monthlyObligationMinor ?? 0,
                  })),
                basis: ["Debts without an EMI or minimum due are left out."],
              }}
            />
            <Stat
              label="Interest a month (estimate)"
              minor={v.monthlyInterestMinor}
              currency={currency}
              locale={locale}
              hint={v.withoutRate > 0 ? `${v.withoutRate} debt(s) without a rate left out` : "At the rates you entered"}
              slip={{
                title: "Interest a month (estimate)",
                formula: "Outstanding × yearly rate ÷ 12, per debt",
                lines: s.rows
                  .filter((r) => v.monthlyInterest.has(r.id))
                  .map((r, i) => ({
                    op: i === 0 ? "" : "+",
                    label: `${r.name} · ${rate(r.interestRateBp ?? 0)} a year`,
                    minor: v.monthlyInterest.get(r.id) ?? 0,
                  })),
                basis: [
                  "A flat estimate on today's balance: real interest depends on your lender's method and dates.",
                  "Rounded to the paisa.",
                ],
              }}
            />
            <Stat
              label="Paid off through FinSight"
              minor={s.principalPaidMinor}
              currency={currency}
              locale={locale}
              tone="income"
              hint={
                <>
                  plus <Money minor={s.chargesPaidMinor} currency={currency} locale={locale} trim /> interest and fees
                </>
              }
            />
          </div>

          {s.highestRate && open.length > 1 && (
            <p className="rounded-lg border bg-card px-4 py-3 text-sm text-muted-foreground">
              Highest rate: <span className="font-medium text-foreground">{s.highestRate.name}</span> at {rate(s.highestRate.rateBp)} a
              year. Extra repayments there save the most interest. This is arithmetic, not advice.
            </p>
          )}

          <div className="grid gap-4 md:grid-cols-2">
            {open.map((r) => (
              <DebtCard key={r.id} row={r} data={v} workspace={w} accounts={accounts} chargeCategories={chargeCategories} />
            ))}
          </div>
          {closed.length > 0 && (
            <Panel title="Paid off" description="Nothing left to repay" bodyClassName="grid gap-4 md:grid-cols-2">
              {closed.map((r) => (
                <DebtCard key={r.id} row={r} data={v} workspace={w} accounts={accounts} chargeCategories={chargeCategories} />
              ))}
            </Panel>
          )}
        </div>
      )}
    </>
  );
}

function DebtCard({
  row: r,
  data: v,
  workspace: w,
  accounts,
  chargeCategories,
}: {
  row: DebtRow;
  data: DebtsData;
  workspace: Workspace;
  accounts: ReturnType<typeof accountOptions>;
  chargeCategories: ReturnType<typeof categoryOptions>;
}) {
  const { currency, locale, dateFormat, today } = w.settings;
  const debt = v.liabilities.get(r.id);
  if (!debt) return null;
  const badge = dueBadge(r, today);
  const payments = v.payments.get(r.id) ?? [];
  const pct = r.progress ? formatRatio(r.progress, 0) : null;

  return (
    <article className="flex flex-col gap-4 rounded-lg border bg-card p-5">
      <header className="flex items-start justify-between gap-3">
        <div className="min-w-0">
          <h3 className="truncate text-[15px] font-semibold">{r.name}</h3>
          <p className="text-xs text-muted-foreground">
            {LIABILITY_TYPE_LABELS[debt.type]}
            {debt.lender ? ` · ${debt.lender}` : ""}
            {r.interestRateBp !== null ? ` · ${rate(r.interestRateBp)} a year` : ""}
          </p>
        </div>
        {badge && <StatusBadge tone={badge.tone}>{badge.text}</StatusBadge>}
      </header>

      <div>
        <p className="text-xl">
          <Money
            minor={r.outstandingMinor}
            currency={currency}
            locale={locale}
            display
            trim
            tone={r.outstandingMinor > 0 ? "expense" : "default"}
          />
          <span className="text-sm text-muted-foreground"> outstanding</span>
        </p>
        {r.outstandingSource === "card-ledger" && r.linkedAccountId && (
          <p className="mt-1 text-xs text-muted-foreground">
            From the{" "}
            <Link href={appHref(w.mode, `/accounts/${r.linkedAccountId}`)} className="underline underline-offset-2">
              {v.accountNames.get(r.linkedAccountId) ?? "card"} account
            </Link>
            &apos;s balance. Pay it with a transfer to the card.
          </p>
        )}
        {r.progress && r.originalPrincipalMinor !== null && (
          <div className="mt-3">
            <ProgressBar bp={r.progressBarBp} tone="income" label={`${r.name}: ${pct} repaid`} />
            <p className="mt-1.5 text-xs text-muted-foreground">
              <Money minor={r.repaidMinor ?? 0} currency={currency} locale={locale} trim /> of{" "}
              <Money minor={r.originalPrincipalMinor} currency={currency} locale={locale} trim /> repaid · {pct}
            </p>
          </div>
        )}
      </div>

      <dl className="grid grid-cols-2 gap-3 text-sm">
        <div>
          <dt className="text-xs text-muted-foreground">
            {r.obligationBasis === "emi" ? "EMI" : r.obligationBasis === "minimum-due" ? "Minimum due" : "Monthly payment"}
          </dt>
          <dd className="font-medium">
            {r.monthlyObligationMinor !== null ? (
              <Money minor={r.monthlyObligationMinor} currency={currency} locale={locale} trim />
            ) : (
              <span className="text-muted-foreground">Not entered</span>
            )}
          </dd>
        </div>
        <div>
          <dt className="text-xs text-muted-foreground">Interest a month (est.)</dt>
          <dd className="font-medium">
            {v.monthlyInterest.has(r.id) ? (
              <Money minor={v.monthlyInterest.get(r.id) ?? 0} currency={currency} locale={locale} trim />
            ) : (
              <span className="text-muted-foreground">No rate entered</span>
            )}
          </dd>
        </div>
        <div>
          <dt className="text-xs text-muted-foreground">Next due</dt>
          <dd className="font-medium">
            {r.nextDueDate ? formatDate(r.nextDueDate, dateFormat) : <span className="text-muted-foreground">Not entered</span>}
          </dd>
        </div>
        <div>
          <dt className="text-xs text-muted-foreground">Expected to close</dt>
          <dd className="font-medium">
            {r.expectedClosureDate ? (
              formatDate(r.expectedClosureDate, dateFormat)
            ) : (
              <span className="text-muted-foreground">Not entered</span>
            )}
          </dd>
        </div>
      </dl>

      {payments.length > 0 && (
        <div>
          <h4 className="mb-1 text-xs font-medium text-muted-foreground">Recent payments</h4>
          <ul className="divide-y divide-rule text-sm">
            {payments.slice(0, 4).map((p) => (
              <li key={p.id} className="flex items-center justify-between gap-3 py-1.5">
                <span className="text-muted-foreground">{formatDate(p.date, dateFormat)}</span>
                <span className="text-xs text-muted-foreground">
                  principal <Money minor={p.principalMinor} currency={currency} locale={locale} trim />
                  {p.interestMinor + p.feesMinor > 0 && (
                    <>
                      {" · charges "}
                      <Money minor={p.interestMinor + p.feesMinor} currency={currency} locale={locale} trim />
                    </>
                  )}
                </span>
                <Money minor={p.amountMinor} currency={currency} locale={locale} className="font-medium" />
              </li>
            ))}
          </ul>
        </div>
      )}

      <footer className="mt-auto flex items-center justify-between gap-2 border-t border-rule pt-3">
        <span className="text-xs text-muted-foreground">
          {r.paymentCount > 0
            ? `${r.paymentCount} payment${r.paymentCount === 1 ? "" : "s"} recorded`
            : r.outstandingSource === "card-ledger"
              ? "Tracked through the card account"
              : "No payments recorded yet"}
        </span>
        <DebtActions debt={debt} outstandingMinor={r.outstandingMinor} accounts={accounts} chargeCategories={chargeCategories} />
      </footer>
    </article>
  );
}
