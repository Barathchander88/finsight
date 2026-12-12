/**
 * Recognises the columns of a bank statement from their header text. Every
 * Indian bank names them a little differently ("Withdrawal Amt.", "Debit",
 * "DR", "Paid out"...), so each header is matched against a few patterns and
 * given a role. Pure: used by the CSV, Excel and PDF readers alike.
 */

export const COLUMN_ROLES = [
  "date",
  "valueDate",
  "description",
  "reference",
  "debit",
  "credit",
  "amount",
  "drcr",
  "balance",
  "serial",
  "other",
] as const;
export type ColumnRole = (typeof COLUMN_ROLES)[number];

export type ColumnMap = Partial<Record<Exclude<ColumnRole, "other" | "serial">, number>>;

/** Lower-case, single spaces, no currency suffix ("(INR )", "(₹)", "in rs."), no trailing dots. */
export function cleanHeader(text: string): string {
  return text
    .toLowerCase()
    .replace(/\s+/g, " ")
    .replace(/\(\s*(inr|₹|rs\.?)\s*\)/g, "")
    .replace(/\b(in )?(inr|rs\.?)$/g, "")
    .replace(/[.:]+(\s|$)/g, "$1")
    .trim();
}

const RULES: ReadonlyArray<[Exclude<ColumnRole, "other">, RegExp]> = [
  ["drcr", /^(dr|cr|debit|credit)\s*(\/|or|-|&)\s*(dr|cr|debit|credit)$|^(dr|cr)\s*\/\s*(cr|dr)\s*(indicator|flag)?$/],
  ["balance", /balance|^bal$/],
  ["valueDate", /^value\s*(date|dt)$/],
  ["date", /(^|\s)(date|dt)$|^date\b/],
  ["serial", /^(s|sl|sr)\s*\.?\s*no$|^#$|^no$|^serial( no)?$/],
  ["reference", /chq|cheque|\bref\b|ref\s*no|reference|utr|instrument|txn id|transaction id/],
  ["debit", /withdrawal|debit|^dr$|paid out|money out/],
  ["credit", /deposit|credit|^cr$|paid in|money in/],
  ["amount", /amount|^amt$/],
  ["description", /narration|particular|description|remark|details|merchant|payee|^transaction$/],
];

export function classifyHeader(text: string): ColumnRole {
  const h = cleanHeader(text);
  if (!h) return "other";
  for (const [role, re] of RULES) if (re.test(h)) return role;
  return "other";
}

/** Roles of a candidate header row, first column wins for each role. */
export function mapColumns(cells: readonly string[]): ColumnMap {
  const map: ColumnMap = {};
  cells.forEach((cell, i) => {
    const role = classifyHeader(cell);
    if (role === "other" || role === "serial") return;
    if (map[role] === undefined) map[role] = i;
  });
  if (map.date === undefined && map.valueDate !== undefined) {
    map.date = map.valueDate;
    delete map.valueDate;
  }
  return map;
}

/**
 * How strongly a row looks like the statement's header: the number of distinct
 * roles it names, or 0 when it lacks a date column or any money column.
 */
export function headerScore(cells: readonly string[]): number {
  const map = mapColumns(cells);
  // A "Debit/Credit" column may be the amount itself; the table reader decides from its values.
  const hasMoney = map.debit !== undefined || map.credit !== undefined || map.amount !== undefined || map.drcr !== undefined;
  if (map.date === undefined || !hasMoney) return 0;
  const roles = Object.keys(map).length;
  return roles >= 3 ? roles : 0;
}
