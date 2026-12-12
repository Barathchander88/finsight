import { Banknote, CreditCard, Landmark, PiggyBank, Wallet, WalletCards } from "lucide-react";
import { Money } from "@/components/shared/money";
import { ACCOUNT_TYPE_LABELS } from "@/lib/validation/setup";
import type { AccountSummary } from "@/lib/overview/build-overview";
import { AddButton } from "./add-button";
import { OverviewSection } from "./overview-section";

const ICONS = {
  savings: PiggyBank,
  current: Landmark,
  cash: Banknote,
  digital_wallet: Wallet,
  credit_card: CreditCard,
  other: WalletCards,
} as const;

export function AccountsPanel({
  accounts,
  currency,
  locale,
  className,
}: {
  accounts: AccountSummary[];
  currency: string;
  locale: string;
  className?: string;
}) {
  const assets = accounts.filter((a) => a.nature === "asset");
  const cards = accounts.filter((a) => a.nature === "liability");

  return (
    <OverviewSection
      id="accounts"
      title="Accounts"
      description="Balances from opening balance plus posted entries"
      action={<AddButton kind="account" label="Add account" />}
      className={className}
    >
      {accounts.length === 0 ? (
        <div className="flex min-h-40 flex-col items-center justify-center rounded-[12px] border border-dashed p-6 text-center">
          <p className="text-sm font-medium">No accounts yet</p>
          <p className="mt-1 max-w-xs text-xs text-muted-foreground">
            Add your bank accounts, cash and cards with today&apos;s balance to see your net worth.
          </p>
        </div>
      ) : (
        <ul className="divide-y divide-rule">
          {[...assets, ...cards].map((a) => {
            const Icon = ICONS[a.type];
            return (
              <li key={a.id} className="flex items-center gap-3 py-2.5 first:pt-0 last:pb-0">
                <span className="grid size-9 shrink-0 place-items-center rounded-lg bg-muted text-muted-foreground">
                  <Icon className="size-4" aria-hidden />
                </span>
                <div className="min-w-0 flex-1">
                  <p className="truncate text-sm font-medium">{a.name}</p>
                  <p className="text-xs text-muted-foreground">
                    {ACCOUNT_TYPE_LABELS[a.type]}
                    {a.entries > 0 ? ` · ${a.entries} ${a.entries === 1 ? "entry" : "entries"}` : " · opening balance only"}
                  </p>
                </div>
                <div className="text-right text-sm font-semibold">
                  {a.nature === "liability" ? (
                    <>
                      <Money
                        minor={-a.balanceMinor}
                        currency={currency}
                        locale={locale}
                        trim
                        tone={a.balanceMinor > 0 ? "expense" : "default"}
                      />
                      <p className="text-[11px] font-normal text-muted-foreground">owed</p>
                    </>
                  ) : (
                    <Money minor={a.balanceMinor} currency={currency} locale={locale} trim tone="auto" />
                  )}
                </div>
              </li>
            );
          })}
        </ul>
      )}
    </OverviewSection>
  );
}
