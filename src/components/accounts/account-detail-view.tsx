import { ArrowLeft } from "lucide-react";
import Link from "next/link";
import { PageHeader, Panel } from "@/components/shared/panel";
import { Stat } from "@/components/shared/stat";
import { StatusBadge } from "@/components/shared/status-badge";
import { TransactionList } from "@/components/shared/transaction-list";
import { Button } from "@/components/ui/button";
import { formatDate } from "@/lib/finance/dates";
import { ACCOUNT_TYPE_LABELS } from "@/lib/validation/setup";
import type { AccountDetail } from "@/lib/views/accounts";
import { appHref, type Workspace } from "@/lib/workspace/types";
import { AccountActions } from "./account-actions";
import { actionTarget } from "./accounts-view";

export function AccountDetailView({ workspace: w, detail }: { workspace: Workspace; detail: AccountDetail }) {
  const { locale, dateFormat } = w.settings;
  const { row, recent, pending } = detail;
  const a = row.account;
  const owed = a.nature === "liability";
  const b = row.balance;
  const cards = new Set(owed ? [a.id] : []);

  return (
    <>
      <Button asChild variant="ghost" size="sm" className="mb-2 -ml-2 text-muted-foreground">
        <Link href={appHref(w.mode, "/accounts")}>
          <ArrowLeft aria-hidden />
          All accounts
        </Link>
      </Button>
      <PageHeader
        title={a.name}
        description={
          <>
            {ACCOUNT_TYPE_LABELS[a.type]}
            {a.institution ? ` · ${a.institution}` : ""} · {a.currency}
            {!a.isActive && (
              <StatusBadge tone="muted" className="ml-2">
                Archived
              </StatusBadge>
            )}
          </>
        }
        actions={<AccountActions account={actionTarget(row)} variant="buttons" />}
      />

      <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
        <Stat
          label={owed ? "Amount owed" : "Balance"}
          minor={b.balanceMinor}
          currency={a.currency}
          locale={locale}
          tone={owed && b.balanceMinor > 0 ? "expense" : "auto"}
          slip={{
            title: owed ? "Amount owed" : "Balance",
            formula: owed ? "Opening amount owed + purchases − payments and refunds" : "Opening balance + money in − money out",
            lines: [
              { op: "", label: `Opening · ${formatDate(a.openingBalanceDate, dateFormat)}`, minor: b.openingMinor },
              { op: "+", label: owed ? "Purchases and charges" : "Money in", minor: b.creditsMinor },
              { op: "−", label: owed ? "Payments and refunds" : "Money out", minor: b.debitsMinor },
              { op: "=", label: owed ? "Amount owed" : "Balance", minor: b.balanceMinor },
            ],
            basis: ["Posted entries dated after the opening balance date.", "Pending entries are left out until they post."],
          }}
        />
        <Stat
          label={`Opening · ${formatDate(a.openingBalanceDate, dateFormat)}`}
          minor={b.openingMinor}
          currency={a.currency}
          locale={locale}
        />
        <Stat
          label={owed ? "Purchases and charges" : "Money in"}
          minor={b.creditsMinor}
          currency={a.currency}
          locale={locale}
          tone={owed ? "default" : "income"}
        />
        <Stat label={owed ? "Payments and refunds" : "Money out"} minor={b.debitsMinor} currency={a.currency} locale={locale} />
      </div>

      <div className="mt-6 grid gap-6 lg:grid-cols-3">
        <Panel
          title="Recent entries"
          description={`${row.entries} in total`}
          className="lg:col-span-2"
          action={
            <Button asChild size="sm" variant="ghost">
              <Link href={appHref(w.mode, `/transactions?account=${a.id}`)}>See all</Link>
            </Button>
          }
        >
          <TransactionList
            transactions={recent}
            categories={w.categories}
            currency={a.currency}
            locale={locale}
            dateFormat={dateFormat}
            liabilityAccountIds={cards}
            emptyText="No entries since the opening balance."
          />
        </Panel>
        <Panel title="Pending" description="Not in the balance until they post">
          <TransactionList
            transactions={pending}
            categories={w.categories}
            currency={a.currency}
            locale={locale}
            dateFormat={dateFormat}
            liabilityAccountIds={cards}
            emptyText="Nothing pending."
          />
        </Panel>
      </div>
    </>
  );
}
