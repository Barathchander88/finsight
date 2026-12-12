/**
 * Monthly trends and the cash-flow statement (PRD §6.3, §15, §18).
 *
 * Cash flow covers money held: active asset accounts (bank, cash, wallets) in
 * the base currency. Card balances are what is owed, so card purchases are not
 * cash outflows until the card is paid; paying it is a transfer out of cash.
 *
 *   closing cash = opening cash + inflows − outflows
 *
 * Moves between two of the user's own asset accounts appear on both sides and
 * net to zero; they are reported separately so the totals stay honest.
 */
import {
  type DateRange,
  type IsoDate,
  addDays,
  endOfMonth,
  fromMonthIndex,
  monthIndex,
  monthName,
  dateParts,
  inRange,
} from "@/lib/finance/dates";
import { sumMinor } from "@/lib/finance/money";
import { type Ratio } from "@/lib/finance/ratio";
import { accountBalance, periodTotals } from "./ledger";
import type { AccountInput, LedgerEntryInput } from "./types";

export interface MonthPoint {
  /** First day of the month. */
  month: IsoDate;
  /** "Dec", or "Dec 25" when the series spans two years. */
  label: string;
  range: DateRange;
  incomeMinor: number;
  expensesMinor: number;
  netMinor: number;
  savingsRate: Ratio;
  /** Running total of net savings from the first month shown. */
  cumulativeNetMinor: number;
}

/** `months` calendar months ending with the month containing `endDate`. */
export function monthlySeries(entries: readonly LedgerEntryInput[], endDate: IsoDate, months: number): MonthPoint[] {
  const endIndex = monthIndex(endDate);
  const startYear = dateParts(fromMonthIndex(endIndex - months + 1)).year;
  const spansYears = startYear !== dateParts(endDate).year;
  const out: MonthPoint[] = [];
  let running = 0;
  for (let i = endIndex - months + 1; i <= endIndex; i += 1) {
    const start = fromMonthIndex(i, 1);
    const range = { start, end: endOfMonth(start) };
    const totals = periodTotals(entries, range);
    running += totals.netSavingsMinor;
    const { month, year } = dateParts(start);
    out.push({
      month: start,
      label: spansYears ? `${monthName(month, "short")} ${String(year).slice(-2)}` : monthName(month, "short"),
      range,
      incomeMinor: totals.incomeMinor,
      expensesMinor: totals.expensesMinor,
      netMinor: totals.netSavingsMinor,
      savingsRate: totals.savingsRate,
      cumulativeNetMinor: running,
    });
  }
  return out;
}

export interface CashFlowEntry extends LedgerEntryInput {
  transferGroupId?: string | null;
}

export interface CashFlowStatement {
  range: DateRange;
  openingMinor: number;
  inflows: { incomeMinor: number; refundsMinor: number; transfersInMinor: number; adjustmentsInMinor: number; newAccountsMinor: number };
  outflows: { expensesMinor: number; transfersOutMinor: number; adjustmentsOutMinor: number };
  /** Moves between two of the user's own cash accounts (both sides above). */
  internalTransfersMinor: number;
  inflowMinor: number;
  outflowMinor: number;
  closingMinor: number;
  /** Cash accounts included. */
  accounts: string[];
  excludedForeignCurrency: string[];
}

export function isCashAccount(account: AccountInput, baseCurrency: string): boolean {
  return account.isActive && account.nature === "asset" && account.currency.toUpperCase() === baseCurrency.toUpperCase();
}

export function cashFlowStatement(
  accounts: readonly AccountInput[],
  entries: readonly CashFlowEntry[],
  range: DateRange,
  baseCurrency: string,
): CashFlowStatement {
  const cash = accounts.filter((a) => isCashAccount(a, baseCurrency) && a.openingBalanceDate <= range.end);
  const excludedForeignCurrency = accounts
    .filter((a) => a.isActive && a.nature === "asset" && a.currency.toUpperCase() !== baseCurrency.toUpperCase())
    .map((a) => a.name);
  const cashIds = new Set(cash.map((a) => a.id));
  const openedOn = new Map(cash.map((a) => [a.id, a.openingBalanceDate]));
  const dayBefore = addDays(range.start, -1);

  const opening: number[] = [];
  const newAccounts: number[] = [];
  for (const a of cash) {
    if (a.openingBalanceDate < range.start) opening.push(accountBalance(a, entries, dayBefore).balanceMinor);
    else newAccounts.push(a.openingBalanceMinor);
  }

  // Which transfer groups stay entirely inside cash accounts.
  const groupLegs = new Map<string, string[]>();
  for (const e of entries) {
    if (e.type !== "transfer" || !e.transferGroupId || e.deleted) continue;
    const legs = groupLegs.get(e.transferGroupId) ?? [];
    legs.push(e.accountId);
    groupLegs.set(e.transferGroupId, legs);
  }
  const internal = (e: CashFlowEntry) => {
    const legs = e.transferGroupId ? groupLegs.get(e.transferGroupId) : undefined;
    return Boolean(legs && legs.length === 2 && legs.every((id) => cashIds.has(id)));
  };

  const b = {
    income: [] as number[],
    refunds: [] as number[],
    tin: [] as number[],
    ain: [] as number[],
    exp: [] as number[],
    tout: [] as number[],
    aout: [] as number[],
    internal: [] as number[],
  };
  for (const e of entries) {
    if (e.deleted || e.status !== "posted" || !cashIds.has(e.accountId) || !inRange(e.date, range)) continue;
    const opened = openedOn.get(e.accountId);
    if (opened && e.date <= opened) continue; // already inside the opening balance
    const d = e.accountDeltaMinor;
    if (e.type === "transfer" && internal(e) && d > 0) b.internal.push(d);
    if (d >= 0) {
      if (e.type === "income") b.income.push(d);
      else if (e.type === "refund") b.refunds.push(d);
      else if (e.type === "transfer") b.tin.push(d);
      else if (e.type === "adjustment") b.ain.push(d);
      else b.ain.push(d); // an expense with a positive delta only happens on cards, never on cash; kept for completeness
    } else {
      const out = -d;
      if (e.type === "expense") b.exp.push(out);
      else if (e.type === "transfer") b.tout.push(out);
      else b.aout.push(out);
    }
  }

  const openingMinor = sumMinor(opening);
  const inflows = {
    incomeMinor: sumMinor(b.income),
    refundsMinor: sumMinor(b.refunds),
    transfersInMinor: sumMinor(b.tin),
    adjustmentsInMinor: sumMinor(b.ain),
    newAccountsMinor: sumMinor(newAccounts),
  };
  const outflows = { expensesMinor: sumMinor(b.exp), transfersOutMinor: sumMinor(b.tout), adjustmentsOutMinor: sumMinor(b.aout) };
  const inflowMinor = sumMinor(Object.values(inflows));
  const outflowMinor = sumMinor(Object.values(outflows));
  return {
    range,
    openingMinor,
    inflows,
    outflows,
    internalTransfersMinor: sumMinor(b.internal),
    inflowMinor,
    outflowMinor,
    closingMinor: openingMinor + inflowMinor - outflowMinor,
    accounts: cash.map((a) => a.name),
    excludedForeignCurrency,
  };
}

/** Cash held now in active base-currency asset accounts. */
export function cashNow(
  accounts: readonly AccountInput[],
  entries: readonly LedgerEntryInput[],
  baseCurrency: string,
  asOf?: IsoDate,
): number {
  return sumMinor(
    accounts
      .filter((a) => isCashAccount(a, baseCurrency) && (!asOf || a.openingBalanceDate <= asOf))
      .map((a) => accountBalance(a, entries, asOf).balanceMinor),
  );
}
