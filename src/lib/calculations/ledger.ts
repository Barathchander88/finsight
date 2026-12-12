/**
 * Base ledger metrics (PRD §18.1, §27).
 *
 * - Only posted, non-deleted entries count. Pending entries are reported apart.
 * - Transfers and adjustments are never income or spending.
 * - Refunds reduce expenses in the period they are posted.
 */
import { type DateRange, type IsoDate, inRange } from "@/lib/finance/dates";
import { sumMinor } from "@/lib/finance/money";
import { type Ratio, ratio } from "@/lib/finance/ratio";
import type { AccountInput, LedgerEntryInput } from "./types";

function counts(entry: LedgerEntryInput, range: DateRange): boolean {
  return entry.status === "posted" && !entry.deleted && inRange(entry.date, range);
}

export interface PeriodTotals {
  incomeMinor: number;
  /** Expenses minus refunds. Can be negative if refunds exceed spending. */
  expensesMinor: number;
  grossExpensesMinor: number;
  refundsMinor: number;
  netSavingsMinor: number;
  savingsRate: Ratio;
  /** Posted entries that counted toward income or expenses. */
  countedEntries: number;
  /** Transfers in the period, excluded from income and expenses. */
  transferEntries: number;
  pendingEntries: number;
}

export function periodTotals(entries: readonly LedgerEntryInput[], range: DateRange): PeriodTotals {
  const income: number[] = [];
  const expenses: number[] = [];
  const refunds: number[] = [];
  let transferEntries = 0;
  let pendingEntries = 0;

  for (const entry of entries) {
    if (entry.deleted || !inRange(entry.date, range)) continue;
    if (entry.status === "pending") {
      pendingEntries += 1;
      continue;
    }
    if (!counts(entry, range)) continue;
    switch (entry.type) {
      case "income":
        income.push(entry.amountMinor);
        break;
      case "expense":
        expenses.push(entry.amountMinor);
        break;
      case "refund":
        refunds.push(entry.amountMinor);
        break;
      case "transfer":
        transferEntries += 1;
        break;
      case "adjustment":
        break;
    }
  }

  const incomeMinor = sumMinor(income);
  const grossExpensesMinor = sumMinor(expenses);
  const refundsMinor = sumMinor(refunds);
  const expensesMinor = grossExpensesMinor - refundsMinor;
  const netSavingsMinor = incomeMinor - expensesMinor;

  return {
    incomeMinor,
    expensesMinor,
    grossExpensesMinor,
    refundsMinor,
    netSavingsMinor,
    savingsRate: ratio(netSavingsMinor, incomeMinor),
    countedEntries: income.length + expenses.length + refunds.length,
    transferEntries,
    pendingEntries,
  };
}

export interface AccountBalance {
  accountId: string;
  openingMinor: number;
  /** Sum of positive posted deltas after the opening date. */
  creditsMinor: number;
  /** Sum of negative posted deltas after the opening date (as a positive number). */
  debitsMinor: number;
  balanceMinor: number;
  pendingDeltaMinor: number;
}

/**
 * Current balance = opening balance + signed posted entries dated after the
 * opening balance date (PRD §9.5).
 */
export function accountBalance(account: AccountInput, entries: readonly LedgerEntryInput[], asOf?: IsoDate): AccountBalance {
  const credits: number[] = [];
  const debits: number[] = [];
  const pending: number[] = [];
  for (const entry of entries) {
    if (entry.accountId !== account.id || entry.deleted) continue;
    if (entry.date <= account.openingBalanceDate) continue;
    if (asOf && entry.date > asOf) continue;
    if (entry.status === "pending") {
      pending.push(entry.accountDeltaMinor);
      continue;
    }
    if (entry.accountDeltaMinor >= 0) credits.push(entry.accountDeltaMinor);
    else debits.push(-entry.accountDeltaMinor);
  }
  const creditsMinor = sumMinor(credits);
  const debitsMinor = sumMinor(debits);
  return {
    accountId: account.id,
    openingMinor: account.openingBalanceMinor,
    creditsMinor,
    debitsMinor,
    balanceMinor: sumMinor([account.openingBalanceMinor, creditsMinor, -debitsMinor]),
    pendingDeltaMinor: sumMinor(pending),
  };
}
