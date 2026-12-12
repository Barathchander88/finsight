import { ArrowLeftRight } from "lucide-react";
import type { Category, Transaction } from "@/lib/data/rows";
import { type DateFormatPreference, formatDate } from "@/lib/finance/dates";
import { ENTRY_TYPE_LABELS } from "@/lib/validation/ledger";
import { cn } from "@/lib/utils";
import { Money } from "./money";
import { StatusBadge } from "./status-badge";

/**
 * A compact, read-only list of ledger entries for module pages (account
 * detail, income history, a budget's spending…). Amounts show their effect on
 * the account: money in is positive, money out negative. The full editable
 * table lives on the Transactions page.
 */
export function TransactionList({
  transactions,
  categories,
  currency,
  locale,
  dateFormat,
  accountNames,
  emptyText = "No entries yet.",
  liabilityAccountIds,
}: {
  transactions: readonly Transaction[];
  categories: readonly Category[];
  currency: string;
  locale: string;
  dateFormat: DateFormatPreference;
  /** Show the account name under each title. */
  accountNames?: ReadonlyMap<string, string>;
  emptyText?: string;
  /** Cards: a positive delta means more owed, so it is shown as money out. */
  liabilityAccountIds?: ReadonlySet<string>;
}) {
  if (transactions.length === 0) return <p className="py-6 text-center text-sm text-muted-foreground">{emptyText}</p>;
  const byId = new Map(categories.map((c) => [c.id, c]));

  return (
    <ul className="divide-y divide-rule">
      {transactions.map((t) => {
        const category = t.categoryId ? byId.get(t.categoryId) : undefined;
        const effect = liabilityAccountIds?.has(t.accountId) ? -t.accountDeltaMinor : t.accountDeltaMinor;
        return (
          <li key={t.id} className="flex items-baseline gap-3 py-2.5">
            {/* Passbook order: the date, the narration, then the amount. */}
            <span className="tabular w-[5.25rem] shrink-0 text-xs leading-tight text-muted-foreground">
              {formatDate(t.date, dateFormat)}
            </span>
            <div className="min-w-0 flex-1">
              <p className="truncate text-sm font-medium">{t.title}</p>
              <p className="flex min-w-0 items-center gap-1.5 text-xs text-muted-foreground">
                {t.type === "transfer" ? (
                  <ArrowLeftRight aria-hidden className="size-3 shrink-0" />
                ) : (
                  <span
                    aria-hidden
                    className="size-2 shrink-0 rounded-full bg-muted-foreground/40"
                    style={category?.colour ? { backgroundColor: category.colour } : undefined}
                  />
                )}
                <span className="truncate">
                  {t.type === "expense" || t.type === "income" ? (category?.name ?? "Uncategorised") : ENTRY_TYPE_LABELS[t.type]}
                  {accountNames?.get(t.accountId) ? ` · ${accountNames.get(t.accountId)}` : ""}
                </span>
              </p>
            </div>
            {t.status === "pending" && (
              <StatusBadge tone="info" className="hidden sm:inline-flex">
                Pending
              </StatusBadge>
            )}
            <Money
              minor={effect}
              currency={currency}
              locale={locale}
              signDisplay="always"
              tone={effect > 0 ? "income" : "default"}
              className={cn("shrink-0 text-sm font-semibold", t.status === "pending" && "text-muted-foreground")}
            />
          </li>
        );
      })}
    </ul>
  );
}
