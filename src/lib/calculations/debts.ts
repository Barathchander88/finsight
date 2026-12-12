/**
 * Debts (PRD §14, §18).
 *
 * - A debt linked to a credit-card account is the same money as that card's
 *   balance: its outstanding amount is the card's ledger balance, and it is
 *   counted once in totals and in net worth.
 * - Monthly obligation = the EMI where entered, otherwise the minimum due.
 * - Repaid so far = original principal − outstanding, when the original is known.
 * - Principal repaid reduces the debt; only interest and fees are expenses.
 * - No payoff date is invented: the expected closure date is shown only when
 *   the user entered one.
 */
import { type IsoDate, daysBetween } from "@/lib/finance/dates";
import { sumMinor } from "@/lib/finance/money";
import { type Ratio, ratio } from "@/lib/finance/ratio";
import type { LiabilityInput } from "./types";

export interface DebtInput extends LiabilityInput {
  type: string;
  originalPrincipalMinor: number | null;
  interestRateBp: number | null;
  monthlyPaymentMinor: number | null;
  minimumDueMinor: number | null;
  nextDueDate: IsoDate | null;
  expectedClosureDate: IsoDate | null;
}

export interface DebtPaymentInput {
  liabilityId: string;
  date: IsoDate;
  principalMinor: number;
  interestMinor: number;
  feesMinor: number;
}

export interface DebtRow {
  id: string;
  name: string;
  type: string;
  outstandingMinor: number;
  /** Where the outstanding figure came from. */
  outstandingSource: "entered" | "card-ledger";
  originalPrincipalMinor: number | null;
  repaidMinor: number | null;
  progress: Ratio | null;
  progressBarBp: number;
  monthlyObligationMinor: number | null;
  obligationBasis: "emi" | "minimum-due" | "none";
  interestRateBp: number | null;
  nextDueDate: IsoDate | null;
  daysUntilDue: number | null;
  principalPaidMinor: number;
  chargesPaidMinor: number;
  paymentCount: number;
  lastPaymentDate: IsoDate | null;
  expectedClosureDate: IsoDate | null;
  linkedAccountId: string | null;
}

export interface DebtSummary {
  outstandingMinor: number;
  monthlyObligationMinor: number;
  principalPaidMinor: number;
  chargesPaidMinor: number;
  rows: DebtRow[];
  /** Debts with no EMI or minimum due entered. */
  withoutObligation: number;
  /** Highest-rate debt with a rate entered. */
  highestRate: { id: string; name: string; rateBp: number } | null;
}

export function debtSummary(
  debts: readonly DebtInput[],
  payments: readonly DebtPaymentInput[],
  cardBalances: ReadonlyMap<string, number>,
  today: IsoDate,
): DebtSummary {
  const rows: DebtRow[] = debts.map((d) => {
    const cardBalance = d.linkedAccountId ? cardBalances.get(d.linkedAccountId) : undefined;
    const outstandingMinor = cardBalance !== undefined ? Math.max(cardBalance, 0) : d.outstandingMinor;
    const own = payments.filter((p) => p.liabilityId === d.id);
    const repaid = d.originalPrincipalMinor !== null ? Math.max(d.originalPrincipalMinor - outstandingMinor, 0) : null;
    const progress = repaid !== null && d.originalPrincipalMinor ? ratio(repaid, d.originalPrincipalMinor) : null;
    const obligation = d.monthlyPaymentMinor ?? d.minimumDueMinor ?? null;
    const last =
      own
        .map((p) => p.date)
        .sort()
        .at(-1) ?? null;
    return {
      id: d.id,
      name: d.name,
      type: d.type,
      outstandingMinor,
      outstandingSource: cardBalance !== undefined ? "card-ledger" : "entered",
      originalPrincipalMinor: d.originalPrincipalMinor,
      repaidMinor: repaid,
      progress,
      progressBarBp: progress?.available ? Math.min(Math.max(progress.basisPoints, 0), 10_000) : 0,
      monthlyObligationMinor: obligation,
      obligationBasis: d.monthlyPaymentMinor !== null ? "emi" : d.minimumDueMinor !== null ? "minimum-due" : "none",
      interestRateBp: d.interestRateBp,
      nextDueDate: d.nextDueDate,
      daysUntilDue: d.nextDueDate ? daysBetween(today, d.nextDueDate) : null,
      principalPaidMinor: sumMinor(own.map((p) => p.principalMinor)),
      chargesPaidMinor: sumMinor(own.map((p) => p.interestMinor + p.feesMinor)),
      paymentCount: own.length,
      lastPaymentDate: last,
      expectedClosureDate: d.expectedClosureDate,
      linkedAccountId: d.linkedAccountId,
    };
  });

  const rated = rows
    .filter((r) => r.interestRateBp !== null && r.outstandingMinor > 0)
    .sort((a, b) => (b.interestRateBp ?? 0) - (a.interestRateBp ?? 0));
  const top = rated[0];
  return {
    outstandingMinor: sumMinor(rows.map((r) => r.outstandingMinor)),
    monthlyObligationMinor: sumMinor(rows.map((r) => r.monthlyObligationMinor ?? 0)),
    principalPaidMinor: sumMinor(rows.map((r) => r.principalPaidMinor)),
    chargesPaidMinor: sumMinor(rows.map((r) => r.chargesPaidMinor)),
    rows: rows.sort((a, b) => b.outstandingMinor - a.outstandingMinor),
    withoutObligation: rows.filter((r) => r.obligationBasis === "none" && r.outstandingMinor > 0).length,
    highestRate: top ? { id: top.id, name: top.name, rateBp: top.interestRateBp ?? 0 } : null,
  };
}

/** One month's interest at an annual rate, rounded half-up to the paisa: outstanding × rate ÷ 12. */
export function monthlyInterestMinor(outstandingMinor: number, annualRateBp: number): number {
  // bp ÷ 10,000 = rate; ÷ 12 months. Integer maths: outstanding × bp ÷ 120,000.
  const numerator = BigInt(outstandingMinor) * BigInt(annualRateBp);
  const q = numerator / 120000n;
  const r = numerator % 120000n;
  return Number(r * 2n >= 120000n ? q + 1n : q);
}
