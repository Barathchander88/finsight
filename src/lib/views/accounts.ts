/**
 * The Accounts module's figures, computed from a workspace. Pure functions:
 * the same code runs for a signed-in user and for the development preview.
 */
import type { Account, Transaction } from "@/lib/data/rows";
import { type AccountBalance, accountBalance } from "@/lib/calculations/ledger";
import type { IsoDate } from "@/lib/finance/dates";
import { sumMinor } from "@/lib/finance/money";
import type { Workspace } from "@/lib/workspace/types";

export interface AccountRow {
  account: Account;
  balance: AccountBalance;
  /** Posted or pending, non-deleted entries on this account. */
  entries: number;
  lastActivity: IsoDate | null;
  /** Counted in totals: active and in the base currency. */
  inTotals: boolean;
}

export interface AccountsSummary {
  rows: AccountRow[];
  assetsMinor: number;
  cardDebtMinor: number;
  /** Assets minus card balances owed. */
  netMinor: number;
  archived: number;
  otherCurrency: number;
}

export function accountRow(account: Account, transactions: readonly Transaction[], baseCurrency: string): AccountRow {
  const own = transactions.filter((t) => t.accountId === account.id && !t.deleted);
  let last: IsoDate | null = null;
  for (const t of own) if (last === null || t.date > last) last = t.date;
  return {
    account,
    balance: accountBalance(account, own),
    entries: own.length,
    lastActivity: last,
    inTotals: account.isActive && account.currency === baseCurrency,
  };
}

export function accountsSummary(w: Workspace): AccountsSummary {
  const rows = w.accounts.map((a) => accountRow(a, w.transactions, w.settings.currency));
  const counted = rows.filter((r) => r.inTotals);
  const assetsMinor = sumMinor(counted.filter((r) => r.account.nature === "asset").map((r) => r.balance.balanceMinor));
  const cardDebtMinor = sumMinor(counted.filter((r) => r.account.nature === "liability").map((r) => r.balance.balanceMinor));
  return {
    rows,
    assetsMinor,
    cardDebtMinor,
    netMinor: assetsMinor - cardDebtMinor,
    archived: rows.filter((r) => !r.account.isActive).length,
    otherCurrency: rows.filter((r) => r.account.isActive && r.account.currency !== w.settings.currency).length,
  };
}

export interface AccountDetail {
  row: AccountRow;
  /** Newest first. */
  recent: Transaction[];
  pending: Transaction[];
}

export function accountDetail(w: Workspace, id: string, limit = 25): AccountDetail | null {
  const account = w.accounts.find((a) => a.id === id);
  if (!account) return null;
  const own = w.transactions.filter((t) => t.accountId === id && !t.deleted);
  const newest = [...own].sort((a, b) => (a.date === b.date ? b.createdAt.localeCompare(a.createdAt) : b.date.localeCompare(a.date)));
  return {
    row: accountRow(account, w.transactions, w.settings.currency),
    recent: newest.filter((t) => t.status === "posted").slice(0, limit),
    pending: newest.filter((t) => t.status === "pending"),
  };
}

/** Signed change needed to bring a balance to the figure the bank shows. */
export function adjustmentDelta(currentMinor: number, actualMinor: number): number {
  return actualMinor - currentMinor;
}
