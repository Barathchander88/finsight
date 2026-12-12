/**
 * The Transactions module's figures and shapes, computed from a workspace.
 * Pure functions: the same code runs for a signed-in user, the development
 * preview and the CSV export.
 */
import type { Account, Transaction } from "@/lib/data/rows";
import { formatDate, type DateFormatPreference } from "@/lib/finance/dates";
import { sumMinor, toDecimalString } from "@/lib/finance/money";
import { parseTransactionFilters, queryTransactions, type TransactionFilters, type TransactionPage } from "@/lib/transactions/query";
import { ENTRY_TYPE_LABELS, PAYMENT_METHOD_LABELS, type TransactionFormInput, type TransferFormInput } from "@/lib/validation/ledger";
import type { Workspace } from "@/lib/workspace/types";

export interface FilteredTotals {
  count: number;
  /** Income and refunds, posted only. */
  inMinor: number;
  /** Expenses, posted only. */
  outMinor: number;
  netMinor: number;
  pending: number;
  /** Transfers and adjustments in the set: they move money but are neither income nor spending. */
  movements: number;
}

/** Totals of a filtered set: what came in, what went out, and the net (posted entries only). */
export function filteredTotals(matches: readonly Transaction[]): FilteredTotals {
  const posted = matches.filter((t) => t.status === "posted");
  const inMinor = sumMinor(posted.filter((t) => t.type === "income" || t.type === "refund").map((t) => t.amountMinor));
  const outMinor = sumMinor(posted.filter((t) => t.type === "expense").map((t) => t.amountMinor));
  return {
    count: matches.length,
    inMinor,
    outMinor,
    netMinor: inMinor - outMinor,
    pending: matches.length - posted.length,
    movements: posted.filter((t) => t.type === "transfer" || t.type === "adjustment").length,
  };
}

/** Money in to the account is positive, out is negative, whatever the account's nature. */
export function flowEffect(t: Pick<Transaction, "accountDeltaMinor">, nature: Account["nature"] | undefined): number {
  return nature === "liability" ? -t.accountDeltaMinor : t.accountDeltaMinor;
}

export interface TransactionsPageModel {
  filters: TransactionFilters;
  page: TransactionPage;
  totals: FilteredTotals;
  tags: string[];
  /** Transfer pair for every transfer row on this page, keyed by group id. */
  transfers: Record<string, TransferInitial>;
  /** Accounts by id, for names and natures. */
  natures: Record<string, Account["nature"]>;
  empty: boolean;
}

export type TransferInitial = Partial<TransferFormInput> & { groupId: string };

export function transactionsPage(w: Workspace, params: Record<string, string | string[] | undefined>): TransactionsPageModel {
  const filters = parseTransactionFilters(params);
  const page = queryTransactions(w.transactions, filters, w.categories);
  const natures = Object.fromEntries(w.accounts.map((a) => [a.id, a.nature]));
  const transfers: Record<string, TransferInitial> = {};
  for (const t of page.rows) {
    if (t.type !== "transfer" || !t.transferGroupId || transfers[t.transferGroupId]) continue;
    const pair = transferInitial(w, t.transferGroupId);
    if (pair) transfers[t.transferGroupId] = pair;
  }
  const tags = [...new Set(w.transactions.flatMap((t) => (t.deleted ? [] : t.tags)))].sort();
  return {
    filters,
    page,
    totals: filteredTotals(page.matches),
    tags,
    transfers,
    natures,
    empty: !w.transactions.some((t) => !t.deleted),
  };
}

/** Form values to edit one transaction (never a transfer leg). */
export function transactionInitial(t: Transaction, nature: Account["nature"] | undefined): Partial<TransactionFormInput> & { id: string } {
  const type = t.type === "transfer" ? "adjustment" : t.type;
  return {
    id: t.id,
    type,
    title: t.title,
    amount: toDecimalString(t.amountMinor),
    date: t.date,
    accountId: t.accountId,
    categoryId: t.categoryId ?? "none",
    paymentMethod: t.paymentMethod ?? "none",
    status: t.status,
    notes: t.notes ?? "",
    tags: t.tags.join(", "),
    reference: t.externalReference ?? "",
    direction: flowEffect(t, nature) > 0 ? "increase" : "decrease",
  };
}

/** The two legs of a transfer as form values; null when a leg is missing. */
export function transferInitial(w: Workspace, groupId: string): TransferInitial | null {
  const legs = w.transactions.filter((t) => t.transferGroupId === groupId && t.type === "transfer" && !t.deleted);
  if (legs.length !== 2) return null;
  const nature = (id: string) => w.accounts.find((a) => a.id === id)?.nature;
  const from = legs.find((t) => flowEffect(t, nature(t.accountId)) < 0);
  const to = legs.find((t) => t !== from);
  if (!from || !to) return null;
  return {
    groupId,
    fromAccountId: from.accountId,
    toAccountId: to.accountId,
    amount: toDecimalString(from.amountMinor),
    date: from.date,
    title: from.title,
    status: from.status,
    notes: from.notes ?? "",
  };
}

export const EXPORT_HEADERS = [
  "Date",
  "Title",
  "Type",
  "Status",
  "Account",
  "Category",
  "Amount",
  "Money in or out",
  "Currency",
  "Payment method",
  "Reference",
  "Tags",
  "Notes",
] as const;

/** CSV rows for the filtered set. Amounts are decimal strings built from paise, never floats. */
export function exportRows(w: Workspace, filters: TransactionFilters, dateFormat: DateFormatPreference = "YYYY-MM-DD"): string[][] {
  const { matches } = queryTransactions(w.transactions, { ...filters, page: 1 }, w.categories);
  const accounts = new Map(w.accounts.map((a) => [a.id, a]));
  const categories = new Map(w.categories.map((c) => [c.id, c]));
  const categoryPath = (id: string | null) => {
    if (!id) return "";
    const c = categories.get(id);
    if (!c) return "";
    const parent = c.parentId ? categories.get(c.parentId) : undefined;
    return parent ? `${parent.name} / ${c.name}` : c.name;
  };
  return matches.map((t) => {
    const account = accounts.get(t.accountId);
    const currency = account?.currency ?? w.settings.currency;
    const effect = flowEffect(t, account?.nature);
    return [
      formatDate(t.date, dateFormat),
      t.title,
      ENTRY_TYPE_LABELS[t.type],
      t.status === "posted" ? "Posted" : "Pending",
      account?.name ?? "",
      categoryPath(t.categoryId),
      toDecimalString(t.amountMinor, currency),
      effect >= 0 ? "In" : "Out",
      currency,
      t.paymentMethod ? PAYMENT_METHOD_LABELS[t.paymentMethod] : "",
      t.externalReference ?? "",
      t.tags.join(", "),
      t.notes ?? "",
    ];
  });
}

export function exportFilename(today: string, filters: TransactionFilters): string {
  const range = filters.from || filters.to ? `-${filters.from ?? "start"}-to-${filters.to ?? "today"}` : "";
  return `finsight-transactions${range}-${today}.csv`;
}
