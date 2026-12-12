/**
 * Bank-statement import (PRD §17): column mapping, row validation and
 * duplicate detection. Runs in the browser for the preview and again on the
 * server before anything is written; nothing here touches the database.
 */
import type { Transaction } from "@/lib/data/rows";
import { type IsoDate, fromParts, isIsoDate } from "@/lib/finance/dates";
import { parseMoney } from "@/lib/finance/money";

export const IMPORT_DATE_FORMATS = ["DD/MM/YYYY", "MM/DD/YYYY", "YYYY-MM-DD", "D MMM YYYY"] as const;
export type ImportDateFormat = (typeof IMPORT_DATE_FORMATS)[number];

export interface ImportMapping {
  date: number | null;
  description: number | null;
  amountMode: "signed" | "split";
  amount: number | null;
  debit: number | null;
  credit: number | null;
  reference: number | null;
  category: number | null;
  dateFormat: ImportDateFormat;
  /** For a single signed column: which sign means money out. */
  outflowSign: "negative" | "positive";
}

const HEADER_HINTS: Record<"date" | "description" | "amount" | "debit" | "credit" | "reference" | "category", RegExp> = {
  date: /^(txn |transaction |value |posting |post )?date$|^date\b/i,
  description: /description|narration|particulars|details|remarks|merchant|payee|^name$/i,
  amount: /^(txn |transaction )?amount( \(inr\)| inr| \(₹\))?$|^amt$/i,
  debit: /debit|withdrawal|^dr\.?$|paid out|money out/i,
  credit: /credit|deposit|^cr\.?$|paid in|money in/i,
  reference: /ref|cheque|chq|utr|transaction id|txn id/i,
  category: /category|^type$/i,
};

function findColumn(headers: readonly string[], hint: RegExp, taken: Set<number>): number | null {
  const idx = headers.findIndex((h, i) => !taken.has(i) && hint.test(h.trim()));
  if (idx < 0) return null;
  taken.add(idx);
  return idx;
}

const MONTHS: Record<string, number> = {
  jan: 1,
  feb: 2,
  mar: 3,
  apr: 4,
  may: 5,
  jun: 6,
  jul: 7,
  aug: 8,
  sep: 9,
  sept: 9,
  oct: 10,
  nov: 11,
  dec: 12,
};

/** Parse a statement date in the chosen format. Two-digit years are 20xx. */
export function parseStatementDate(value: string, format: ImportDateFormat): IsoDate | null {
  const v = value.trim().replace(/\s+\d{1,2}:\d{2}(:\d{2})?(\s?[AP]M)?$/i, "");
  if (!v) return null;
  const year = (y: string) => (y.length === 2 ? 2000 + Number(y) : Number(y));
  let parts: [number, number, number] | null = null;
  if (format === "YYYY-MM-DD") {
    const m = /^(\d{4})[-/.](\d{1,2})[-/.](\d{1,2})$/.exec(v);
    if (m) parts = [Number(m[1]), Number(m[2]), Number(m[3])];
  } else if (format === "D MMM YYYY") {
    const m = /^(\d{1,2})[\s\-/.]([A-Za-z]{3,9})[\s\-/.,]*(\d{2}|\d{4})$/.exec(v);
    const month = m ? MONTHS[m[2]!.slice(0, m[2]!.length >= 4 && m[2]!.toLowerCase().startsWith("sept") ? 4 : 3).toLowerCase()] : undefined;
    if (m && month) parts = [year(m[3]!), month, Number(m[1])];
  } else {
    const m = /^(\d{1,2})[-/.](\d{1,2})[-/.](\d{2}|\d{4})$/.exec(v);
    if (m) {
      const a = Number(m[1]);
      const b = Number(m[2]);
      parts = format === "DD/MM/YYYY" ? [year(m[3]!), b, a] : [year(m[3]!), a, b];
    }
  }
  if (!parts) return null;
  const [y, mo, d] = parts;
  if (y < 1990 || y > 2100) return null;
  try {
    const iso = fromParts(y, mo, d);
    return isIsoDate(iso) ? iso : null;
  } catch {
    return null;
  }
}

/** Guess the date format from sample values; Indian banks default to day first. */
export function guessDateFormat(samples: readonly string[]): ImportDateFormat {
  const values = samples.map((s) => s.trim()).filter(Boolean);
  if (values.length && values.every((v) => /^\d{4}[-/.]\d{1,2}[-/.]\d{1,2}/.test(v))) return "YYYY-MM-DD";
  if (values.some((v) => /^\d{1,2}[\s\-/.][A-Za-z]{3}/.test(v))) return "D MMM YYYY";
  let dayFirst = 0;
  let monthFirst = 0;
  for (const v of values) {
    const m = /^(\d{1,2})[-/.](\d{1,2})[-/.]/.exec(v);
    if (!m) continue;
    if (Number(m[1]) > 12) dayFirst += 1;
    if (Number(m[2]) > 12) monthFirst += 1;
  }
  return monthFirst > dayFirst ? "MM/DD/YYYY" : "DD/MM/YYYY";
}

export function guessMapping(headers: readonly string[], rows: readonly string[][]): ImportMapping {
  const taken = new Set<number>();
  const date = findColumn(headers, HEADER_HINTS.date, taken);
  const debit = findColumn(headers, HEADER_HINTS.debit, taken);
  const credit = findColumn(headers, HEADER_HINTS.credit, taken);
  const amount = findColumn(headers, HEADER_HINTS.amount, taken);
  const description = findColumn(headers, HEADER_HINTS.description, taken);
  const reference = findColumn(headers, HEADER_HINTS.reference, taken);
  const category = findColumn(headers, HEADER_HINTS.category, taken);
  const samples = date === null ? [] : rows.slice(0, 50).map((r) => r[date] ?? "");
  return {
    date,
    description,
    amountMode: debit !== null && credit !== null ? "split" : "signed",
    amount: amount ?? (debit === null || credit === null ? (debit ?? credit) : null),
    debit,
    credit,
    reference,
    category,
    dateFormat: guessDateFormat(samples),
    outflowSign: "negative",
  };
}

/** Parse a statement amount: "₹1,23,456.50", "(500.00)", "500 Dr", "500.00(Cr)", "-500". Returns signed paise. */
export function parseStatementAmount(value: string): { ok: true; minor: number } | { ok: false; error: string } {
  let v = value.trim();
  if (!v || v === "-" || v === "—") return { ok: true, minor: 0 };
  let negative = false;
  // Kotak-style balance flags: "60,000.00(Cr)", "1,200.00 (Dr)".
  const flag = /\s*\((dr|cr)\.?\)$/i.exec(v);
  if (flag) v = `${v.slice(0, flag.index)} ${flag[1]}`;
  if (/^\(.*\)$/.test(v)) {
    negative = true;
    v = v.slice(1, -1);
  }
  const suffix = /\s*(dr|cr)\.?$/i.exec(v);
  if (suffix) {
    if (suffix[1]!.toLowerCase() === "dr") negative = !negative;
    v = v.slice(0, suffix.index);
  }
  v = v.replace(/^(₹|rs\.?|inr)\s*/i, "").replace(/\s+/g, "");
  if (v.startsWith("-") || v.startsWith("−")) {
    negative = !negative;
    v = v.slice(1);
  } else if (v.startsWith("+")) {
    v = v.slice(1);
  }
  const parsed = parseMoney(v, "INR", { allowZero: true });
  if (!parsed.ok) return { ok: false, error: `“${value}” is not an amount` };
  return { ok: true, minor: negative ? -parsed.minor : parsed.minor };
}

export type ImportRowType = "income" | "expense" | "refund";

export interface ImportRow {
  /** 1-based line in the file, counting the header as line 1. */
  line: number;
  date: IsoDate | null;
  title: string;
  amountMinor: number;
  type: ImportRowType;
  reference: string | null;
  categoryId: string | null;
  categoryName: string | null;
  errors: string[];
  duplicate: null | "in-file" | "already-recorded";
  /** Selected for import by default: valid and not a duplicate. */
  include: boolean;
}

const REFUND_WORDS = /\b(refund|reversal|reversed|returned|chargeback)\b/i;

export function normaliseTitle(title: string): string {
  return title.toLowerCase().replace(/[^a-z0-9]+/g, "");
}

export function duplicateKey(date: string, amountMinor: number, direction: "in" | "out", title: string): string {
  return `${date}|${amountMinor}|${direction}|${normaliseTitle(title)}`;
}

export interface ValidateOptions {
  mapping: ImportMapping;
  accountId: string;
  /** Existing ledger, to find rows already recorded. */
  existing: ReadonlyArray<
    Pick<Transaction, "accountId" | "date" | "amountMinor" | "accountDeltaMinor" | "title" | "externalReference" | "deleted">
  >;
  /** Account nature decides which sign of delta is "money in". */
  accountNature: "asset" | "liability";
  categories: ReadonlyArray<{ id: string; name: string; type: "expense" | "income"; isArchived?: boolean }>;
  today: IsoDate;
}

export function validateRows(rows: readonly string[][], o: ValidateOptions): ImportRow[] {
  const { mapping } = o;
  const existingKeys = new Set<string>();
  const existingRefs = new Set<string>();
  for (const t of o.existing) {
    if (t.deleted || t.accountId !== o.accountId) continue;
    const moneyIn = o.accountNature === "asset" ? t.accountDeltaMinor > 0 : t.accountDeltaMinor < 0;
    existingKeys.add(duplicateKey(t.date, t.amountMinor, moneyIn ? "in" : "out", t.title));
    if (t.externalReference) existingRefs.add(t.externalReference.trim().toLowerCase());
  }
  const byName = new Map<string, string>();
  for (const c of o.categories) if (!c.isArchived) byName.set(`${c.type}:${c.name.trim().toLowerCase()}`, c.id);

  const seen = new Set<string>();
  return rows.map((cells, index) => {
    const errors: string[] = [];
    const cell = (col: number | null) => (col === null ? "" : (cells[col] ?? "").trim());

    const rawDate = cell(mapping.date);
    const date = mapping.date === null ? null : parseStatementDate(rawDate, mapping.dateFormat);
    if (mapping.date === null) errors.push("Choose the date column");
    else if (!date) errors.push(rawDate ? `“${rawDate}” is not a ${mapping.dateFormat} date` : "Date is missing");
    else if (date > o.today) errors.push("Date is in the future");

    let title = cell(mapping.description).replace(/\s+/g, " ");
    if (!title) title = "Imported transaction";
    if (title.length > 140) title = `${title.slice(0, 139)}…`;

    let signed = 0;
    if (mapping.amountMode === "split") {
      const debit = parseStatementAmount(cell(mapping.debit));
      const credit = parseStatementAmount(cell(mapping.credit));
      if (!debit.ok) errors.push(debit.error);
      if (!credit.ok) errors.push(credit.error);
      if (debit.ok && credit.ok) {
        if (Math.abs(debit.minor) > 0 && Math.abs(credit.minor) > 0) errors.push("Both debit and credit have a value");
        signed = Math.abs(credit.minor) - Math.abs(debit.minor);
      }
    } else {
      const amount = parseStatementAmount(cell(mapping.amount));
      if (mapping.amount === null) errors.push("Choose the amount column");
      else if (!amount.ok) errors.push(amount.error);
      else signed = mapping.outflowSign === "negative" ? amount.minor : -amount.minor;
    }
    if (errors.length === 0 && signed === 0) errors.push("Amount is zero");

    const direction: "in" | "out" = signed > 0 ? "in" : "out";
    const amountMinor = Math.abs(signed);
    const type: ImportRowType = direction === "out" ? "expense" : REFUND_WORDS.test(title) ? "refund" : "income";
    const reference = cell(mapping.reference) || null;

    const categoryName = cell(mapping.category) || null;
    const categoryType = type === "income" ? "income" : "expense";
    const categoryId = categoryName ? (byName.get(`${categoryType}:${categoryName.toLowerCase()}`) ?? null) : null;

    let duplicate: ImportRow["duplicate"] = null;
    if (errors.length === 0 && date) {
      const key = duplicateKey(date, amountMinor, direction, title);
      if (existingKeys.has(key) || (reference && existingRefs.has(reference.toLowerCase()))) duplicate = "already-recorded";
      else if (seen.has(key) || (reference && seen.has(`ref:${reference.toLowerCase()}`))) duplicate = "in-file";
      seen.add(key);
      if (reference) seen.add(`ref:${reference.toLowerCase()}`);
    }

    return {
      line: index + 2,
      date,
      title,
      amountMinor,
      type,
      reference,
      categoryId,
      categoryName,
      errors,
      duplicate,
      include: errors.length === 0 && duplicate === null,
    };
  });
}

export interface ImportSummary {
  total: number;
  valid: number;
  invalid: number;
  duplicates: number;
  selected: number;
  inflowMinor: number;
  outflowMinor: number;
}

export function summariseImport(rows: readonly ImportRow[]): ImportSummary {
  const selected = rows.filter((r) => r.include && r.errors.length === 0);
  return {
    total: rows.length,
    valid: rows.filter((r) => r.errors.length === 0).length,
    invalid: rows.filter((r) => r.errors.length > 0).length,
    duplicates: rows.filter((r) => r.duplicate !== null).length,
    selected: selected.length,
    inflowMinor: selected.filter((r) => r.type !== "expense").reduce((a, r) => a + r.amountMinor, 0),
    outflowMinor: selected.filter((r) => r.type === "expense").reduce((a, r) => a + r.amountMinor, 0),
  };
}
