/**
 * Net worth = total assets − total liabilities (PRD §18.1, §27).
 *
 * Double-counting guards:
 * - A debt linked to a credit-card account is the same money as that account's
 *   balance, so it is counted once (through the account).
 * - Savings goals are earmarks on money already in accounts; they never add to
 *   net worth.
 * - A holding without a valuation is counted at cost and flagged, never shown
 *   as a market value.
 */
import type { IsoDate } from "@/lib/finance/dates";
import { sumMinor } from "@/lib/finance/money";
import { accountBalance } from "./ledger";
import type { AccountInput, HoldingInput, LedgerEntryInput, LiabilityInput } from "./types";

export interface NetWorthLine {
  id: string;
  label: string;
  kind: "account" | "holding" | "liability";
  amountMinor: number;
  note?: string;
}

export interface NetWorth {
  assetsMinor: number;
  liabilitiesMinor: number;
  netWorthMinor: number;
  assets: NetWorthLine[];
  liabilities: NetWorthLine[];
  /** Plain-language caveats shown next to the figure. */
  notes: string[];
  /** Accounts in a different currency are excluded until FX is supported. */
  excludedForeignCurrency: string[];
}

export interface NetWorthInput {
  baseCurrency: string;
  accounts: readonly AccountInput[];
  entries: readonly LedgerEntryInput[];
  holdings: readonly HoldingInput[];
  liabilities: readonly LiabilityInput[];
  /**
   * Value the position at the end of this day: later entries are ignored and
   * accounts opened after it are left out. Holdings and debts carry their
   * latest recorded values. Omit for "everything recorded".
   */
  asOf?: IsoDate;
}

export function netWorth(input: NetWorthInput): NetWorth {
  const assets: NetWorthLine[] = [];
  const liabilities: NetWorthLine[] = [];
  const notes: string[] = [];
  const excludedForeignCurrency: string[] = [];
  // Every active liability account, even one opened after `asOf`, so a debt
  // linked to it is never counted as separate money.
  const liabilityAccountIds = new Set(input.accounts.filter((a) => a.isActive && a.nature === "liability").map((a) => a.id));

  for (const account of input.accounts) {
    if (!account.isActive) continue;
    if (input.asOf && account.openingBalanceDate > input.asOf) continue;
    if (account.currency.toUpperCase() !== input.baseCurrency.toUpperCase()) {
      excludedForeignCurrency.push(account.name);
      continue;
    }
    const { balanceMinor } = accountBalance(account, input.entries, input.asOf);
    if (account.nature === "asset") {
      assets.push({ id: account.id, label: account.name, kind: "account", amountMinor: balanceMinor });
    } else {
      liabilities.push({ id: account.id, label: account.name, kind: "account", amountMinor: balanceMinor });
    }
  }

  let atCost = 0;
  for (const holding of input.holdings) {
    const valued = holding.currentValueMinor !== null;
    if (!valued) atCost += 1;
    assets.push({
      id: holding.id,
      label: holding.name,
      kind: "holding",
      amountMinor: holding.currentValueMinor ?? holding.investedMinor,
      note: valued ? undefined : "Valued at cost — no valuation entered",
    });
  }
  if (atCost > 0) {
    notes.push(
      `${atCost} investment${atCost === 1 ? " is" : "s are"} counted at the amount invested because no current value has been entered.`,
    );
  }

  let linked = 0;
  for (const liability of input.liabilities) {
    if (liability.linkedAccountId && liabilityAccountIds.has(liability.linkedAccountId)) {
      linked += 1;
      continue;
    }
    liabilities.push({
      id: liability.id,
      label: liability.name,
      kind: "liability",
      amountMinor: liability.outstandingMinor,
    });
  }
  if (linked > 0) {
    notes.push(
      `${linked} debt${linked === 1 ? " is" : "s are"} the same money as a credit-card balance and ${linked === 1 ? "is" : "are"} counted once.`,
    );
  }
  if (excludedForeignCurrency.length > 0) {
    notes.push(`Accounts in other currencies are not included yet: ${excludedForeignCurrency.join(", ")}.`);
  }

  const assetsMinor = sumMinor(assets.map((a) => a.amountMinor));
  const liabilitiesMinor = sumMinor(liabilities.map((l) => l.amountMinor));
  return {
    assetsMinor,
    liabilitiesMinor,
    netWorthMinor: assetsMinor - liabilitiesMinor,
    assets,
    liabilities,
    notes,
    excludedForeignCurrency,
  };
}
