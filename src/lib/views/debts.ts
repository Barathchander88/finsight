/**
 * The Debts module's figures. A debt linked to a credit-card account takes its
 * outstanding amount from that card's ledger balance, so it is counted once.
 */
import { type DebtSummary, debtSummary, monthlyInterestMinor } from "@/lib/calculations/debts";
import { accountBalance } from "@/lib/calculations/ledger";
import type { Liability, LiabilityPayment } from "@/lib/data/rows";
import { sumMinor } from "@/lib/finance/money";
import type { Workspace } from "@/lib/workspace/types";

export interface DebtsView {
  summary: DebtSummary;
  liabilities: Map<string, Liability>;
  /** Newest first, per debt. */
  payments: Map<string, LiabilityPayment[]>;
  /** One month's interest at the entered rate, per debt with a rate. */
  monthlyInterest: Map<string, number>;
  monthlyInterestMinor: number;
  /** Debts without a rate entered (left out of the interest estimate). */
  withoutRate: number;
  accountNames: Map<string, string>;
}

export function cardBalances(w: Workspace): Map<string, number> {
  const out = new Map<string, number>();
  for (const a of w.accounts) {
    if (a.nature !== "liability") continue;
    out.set(a.id, accountBalance(a, w.transactions).balanceMinor);
  }
  return out;
}

export function debtsView(w: Workspace): DebtsView {
  const summary = debtSummary(w.liabilities, w.liabilityPayments, cardBalances(w), w.settings.today);
  const payments = new Map<string, LiabilityPayment[]>();
  for (const p of [...w.liabilityPayments].sort((a, b) => b.date.localeCompare(a.date) || b.id.localeCompare(a.id))) {
    const list = payments.get(p.liabilityId) ?? [];
    list.push(p);
    payments.set(p.liabilityId, list);
  }
  const monthlyInterest = new Map<string, number>();
  for (const r of summary.rows) {
    if (r.interestRateBp !== null && r.outstandingMinor > 0)
      monthlyInterest.set(r.id, monthlyInterestMinor(r.outstandingMinor, r.interestRateBp));
  }
  return {
    summary,
    liabilities: new Map(w.liabilities.map((l) => [l.id, l])),
    payments,
    monthlyInterest,
    monthlyInterestMinor: sumMinor([...monthlyInterest.values()]),
    withoutRate: summary.rows.filter((r) => r.interestRateBp === null && r.outstandingMinor > 0).length,
    accountNames: new Map(w.accounts.map((a) => [a.id, a.name])),
  };
}
