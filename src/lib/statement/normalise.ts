/**
 * Turns a found statement table into a clean CSV the existing import flow
 * already understands: ISO dates, plain decimal amounts (no commas, no "Dr"),
 * and header names the column guesser maps without help. The server parses
 * and validates this CSV again before anything is saved.
 */
import { toCsv } from "@/lib/csv/csv";
import type { IsoDate } from "@/lib/finance/dates";
import { type BalanceCheck, checkRunningBalance } from "./balance";
import type { StatementTable } from "./table";

/** Paise as a plain decimal string: 123456 → "1234.56", −5 → "-0.05". */
export function plainAmount(minor: number): string {
  const abs = Math.abs(minor);
  const rupees = Math.floor(abs / 100);
  const paise = String(abs % 100).padStart(2, "0");
  return `${minor < 0 ? "-" : ""}${rupees}.${paise}`;
}

export const NORMALISED_HEADERS = {
  split: ["Date", "Description", "Reference", "Withdrawal", "Deposit"],
  signed: ["Date", "Description", "Reference", "Amount"],
} as const;

export function toNormalisedCsv(table: StatementTable): string {
  const signed = table.amountStyle === "signed";
  const hasBalance = table.columns.balance !== undefined;
  const headers: string[] = [...(signed ? NORMALISED_HEADERS.signed : NORMALISED_HEADERS.split), ...(hasBalance ? ["Balance"] : [])];
  const rows = table.rows.map((r) => {
    const money = signed
      ? [r.unreadable?.amount ?? plainAmount(r.signedMinor)]
      : [r.unreadable?.out ?? (r.outMinor ? plainAmount(r.outMinor) : ""), r.unreadable?.in ?? (r.inMinor ? plainAmount(r.inMinor) : "")];
    return [
      r.date,
      r.description,
      r.reference,
      ...money,
      ...(hasBalance ? [r.balanceMinor === null ? "" : plainAmount(r.balanceMinor)] : []),
    ];
  });
  return toCsv(headers, rows);
}

export interface StatementSummary {
  transactions: number;
  from: IsoDate | null;
  to: IsoDate | null;
  balance: BalanceCheck;
}

export function summariseStatement(table: StatementTable): StatementSummary {
  const dates = table.rows.map((r) => r.date).sort();
  return {
    transactions: table.rows.length,
    from: dates[0] ?? null,
    to: dates[dates.length - 1] ?? null,
    balance: checkRunningBalance(table),
  };
}
