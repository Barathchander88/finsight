import { Banknote, CreditCard, Landmark, PiggyBank, Wallet, WalletCards } from "lucide-react";
import Link from "next/link";
import { AddButton } from "@/components/dashboard/add-button";
import { PageHeader, Panel } from "@/components/shared/panel";
import { EmptyState } from "@/components/shared/empty-state";
import { Money } from "@/components/shared/money";
import { Stat } from "@/components/shared/stat";
import { StatusBadge } from "@/components/shared/status-badge";
import { type DateFormatPreference, formatDate } from "@/lib/finance/dates";
import { ACCOUNT_TYPE_LABELS } from "@/lib/validation/setup";
import { type AccountRow, accountsSummary } from "@/lib/views/accounts";
import { appHref, type Workspace } from "@/lib/workspace/types";
import { AccountActions, type AccountActionTarget } from "./account-actions";

export const ACCOUNT_ICONS = {
  savings: PiggyBank,
  current: Landmark,
  cash: Banknote,
  digital_wallet: Wallet,
  credit_card: CreditCard,
  other: WalletCards,
} as const;

export function actionTarget(row: AccountRow): AccountActionTarget {
  const a = row.account;
  return {
    id: a.id,
    name: a.name,
    type: a.type,
    nature: a.nature,
    institution: a.institution,
    currency: a.currency,
    openingBalanceMinor: a.openingBalanceMinor,
    openingBalanceDate: a.openingBalanceDate,
    isActive: a.isActive,
    balanceMinor: row.balance.balanceMinor,
  };
}

export function AccountsView({ workspace: w }: { workspace: Workspace }) {
  const { currency, locale, dateFormat } = w.settings;
  const s = accountsSummary(w);
  const active = s.rows.filter((r) => r.account.isActive);
  const archived = s.rows.filter((r) => !r.account.isActive);
  const banks = active.filter((r) => r.account.nature === "asset");
  const cards = active.filter((r) => r.account.nature === "liability");

  return (
    <>
      <PageHeader
        title="Accounts"
        description="Every balance is the opening balance plus the posted entries after it."
        actions={
          <>
            <AddButton kind="transfer" label="Transfer" variant="outline" />
            <AddButton kind="account" label="Add account" variant="default" />
          </>
        }
      />

      {s.rows.length === 0 ? (
        <EmptyState
          icon={Landmark}
          title="Add your first account"
          action={<AddButton kind="account" label="Add account" variant="default" />}
        >
          Add your bank accounts, cash and cards with today&apos;s balance. Everything else in FinSight builds on them.
        </EmptyState>
      ) : (
        <div className="flex flex-col gap-6">
          <div className="grid gap-3 sm:grid-cols-3">
            <Stat
              label="Money in accounts"
              minor={s.assetsMinor}
              currency={currency}
              locale={locale}
              hint={`${banks.filter((r) => r.inTotals).length} bank, cash and wallet accounts`}
            />
            <Stat
              label="Owed on cards"
              minor={s.cardDebtMinor}
              currency={currency}
              locale={locale}
              tone={s.cardDebtMinor > 0 ? "expense" : "default"}
              hint={`${cards.filter((r) => r.inTotals).length} credit cards`}
            />
            <Stat
              label="Net of cards"
              minor={s.netMinor}
              currency={currency}
              locale={locale}
              tone="auto"
              slip={{
                title: "Net of cards",
                formula: "Money in accounts − amount owed on cards",
                lines: [
                  { op: "", label: "Money in accounts", minor: s.assetsMinor },
                  { op: "−", label: "Owed on cards", minor: s.cardDebtMinor },
                  { op: "=", label: "Net of cards", minor: s.netMinor },
                ],
                basis: [
                  "Active accounts in your base currency only.",
                  "Pending entries are left out until they post.",
                  ...(s.otherCurrency > 0 ? [`${s.otherCurrency} account(s) in another currency are listed but not added.`] : []),
                ],
              }}
            />
          </div>

          <AccountGroup title="Bank, cash and wallets" rows={banks} workspace={w} dateFormat={dateFormat} />
          {cards.length > 0 && <AccountGroup title="Credit cards" rows={cards} workspace={w} dateFormat={dateFormat} />}
          {archived.length > 0 && (
            <AccountGroup
              title="Archived"
              description="Hidden from pickers and totals. Their history stays in reports."
              rows={archived}
              workspace={w}
              dateFormat={dateFormat}
            />
          )}
        </div>
      )}
    </>
  );
}

function AccountGroup({
  title,
  description,
  rows,
  workspace: w,
  dateFormat,
}: {
  title: string;
  description?: string;
  rows: AccountRow[];
  workspace: Workspace;
  dateFormat: DateFormatPreference;
}) {
  const { locale } = w.settings;
  return (
    <Panel title={title} description={description} bodyClassName="px-0 pb-1">
      {rows.length === 0 ? (
        <p className="px-5 pb-4 text-sm text-muted-foreground">None yet.</p>
      ) : (
        <ul className="divide-y divide-rule border-t border-rule">
          {rows.map((r) => {
            const a = r.account;
            const Icon = ACCOUNT_ICONS[a.type];
            const owed = a.nature === "liability";
            const utilisation = owed && a.creditLimitMinor ? Math.round((r.balance.balanceMinor / a.creditLimitMinor) * 100) : null;
            return (
              <li key={a.id} className="flex items-center gap-3 px-5 py-3">
                <span className="grid size-10 shrink-0 place-items-center rounded-lg bg-muted text-muted-foreground">
                  <Icon className="size-4.5" aria-hidden />
                </span>
                <div className="min-w-0 flex-1">
                  <Link href={appHref(w.mode, `/accounts/${a.id}`)} className="truncate text-sm font-semibold hover:underline">
                    {a.name}
                  </Link>
                  <p className="truncate text-xs text-muted-foreground">
                    {ACCOUNT_TYPE_LABELS[a.type]}
                    {a.institution ? ` · ${a.institution}` : ""}
                    {r.lastActivity ? ` · last entry ${formatDate(r.lastActivity, dateFormat)}` : " · opening balance only"}
                  </p>
                </div>
                <div className="flex flex-col items-end gap-1">
                  <span className="text-[15px] font-semibold">
                    <Money
                      minor={owed ? -r.balance.balanceMinor : r.balance.balanceMinor}
                      currency={a.currency}
                      locale={locale}
                      tone="auto"
                    />
                  </span>
                  <span className="flex gap-1">
                    {owed && (
                      <span className="text-xs text-muted-foreground">owed{utilisation !== null ? ` · ${utilisation}% of limit` : ""}</span>
                    )}
                    {!r.inTotals && a.isActive && <StatusBadge tone="muted">Not in totals ({a.currency})</StatusBadge>}
                    {r.balance.pendingDeltaMinor !== 0 && (
                      <span className="text-xs text-muted-foreground">
                        <Money
                          minor={owed ? -r.balance.pendingDeltaMinor : r.balance.pendingDeltaMinor}
                          currency={a.currency}
                          locale={locale}
                          signDisplay="always"
                        />{" "}
                        pending
                      </span>
                    )}
                  </span>
                </div>
                <AccountActions account={actionTarget(r)} />
              </li>
            );
          })}
        </ul>
      )}
    </Panel>
  );
}
