/**
 * Finds the transaction table inside a bank statement and reads its rows.
 *
 * A statement as banks hand it out is a grid of cells: a preamble (name,
 * address, account number, IFSC), a header row, the transactions (sometimes
 * with the narration wrapped onto extra lines, separator rows of asterisks,
 * and the header repeated on every PDF page), then footer lines (opening and
 * closing balance, totals, "end of statement"). This module locates the
 * header by its column names, keeps the dated rows, glues wrapped narration
 * back on, and turns every amount into integer paise. Pure, no I/O.
 */
import { guessDateFormat, type ImportDateFormat, parseStatementAmount, parseStatementDate } from "@/lib/csv/import";
import type { IsoDate } from "@/lib/finance/dates";
import { type ColumnMap, headerScore, mapColumns } from "./columns";

/** How the statement shows the direction of money. */
export type AmountStyle = "split" | "drcr" | "signed";

export interface StatementRow {
  /** Index of the row in the grid the table was found in. */
  sourceRow: number;
  date: IsoDate;
  description: string;
  reference: string;
  /** Money out and in, positive paise (split and Dr/Cr styles). */
  outMinor: number;
  inMinor: number;
  /** Signed amount as printed (signed style only). */
  signedMinor: number;
  /** Raw text of an amount cell that could not be read; passed on so the import preview shows the error. */
  unreadable: { out?: string; in?: string; amount?: string } | null;
  /** Running balance printed on the row, if any. */
  balanceMinor: number | null;
}

export interface StatementTable {
  headerIndex: number;
  header: string[];
  columns: ColumnMap;
  amountStyle: AmountStyle;
  dateFormat: ImportDateFormat;
  rows: StatementRow[];
  /** Opening balance when the statement prints one (as a row or in the footer). */
  openingBalanceMinor: number | null;
}

const HEADER_SEARCH_ROWS = 80;
const SEPARATOR = /^[\s*\-=_.~|]+$/;
const FOOTER =
  /\b(opening|closing|available|ledger|clear|effective)\s+bal(ance)?\b|statement summary|end of (the )?statement|grand total|^total\b|\btotals?\s*:|generated (on|by)|computer[- ]generated|system[- ]generated|page \d+\s*(of|\/)\s*\d+|abbreviations?|legends?\b|disclaimer|registered office|this is an? /i;
const OPENING = /opening\s+bal(ance)?|\bb\/f\b|brought\s+forward|balance\s+forward/i;
const DRCR_VALUE = /^(dr|cr|d|c|debit|credit)\.?$/i;
const ISO_LIKE = /^(\d{4})-(\d{2})-(\d{2})(?:[T\s].*)?$/;

const text = (cells: readonly string[], col: number | undefined) =>
  col === undefined ? "" : (cells[col] ?? "").replace(/\s+/g, " ").trim();

/** A date in the statement's format, or an ISO date (Excel cells), or null. */
export function parseCellDate(value: string, format: ImportDateFormat): IsoDate | null {
  const v = value.trim();
  if (!v || !/\d/.test(v)) return null;
  const iso = ISO_LIKE.exec(v);
  if (iso) return parseStatementDate(`${iso[1]}-${iso[2]}-${iso[3]}`, "YYYY-MM-DD");
  return parseStatementDate(v, format);
}

function isBlank(cells: readonly string[]): boolean {
  return cells.every((c) => !c || !c.trim());
}

function joined(cells: readonly string[]): string {
  return cells
    .map((c) => (c ?? "").trim())
    .filter(Boolean)
    .join(" ");
}

/** The first row in the top of the grid that reads as the statement's header. */
export function findHeaderRow(grid: readonly (readonly string[])[]): number | null {
  let best: { index: number; score: number } | null = null;
  const limit = Math.min(grid.length, HEADER_SEARCH_ROWS);
  for (let i = 0; i < limit; i += 1) {
    const score = headerScore(grid[i]!);
    if (score > 0 && (!best || score > best.score)) best = { index: i, score };
    // A strong header (date, narration, money and balance) ends the search early.
    if (best && best.score >= 4) break;
  }
  return best?.index ?? null;
}

function readAmount(raw: string): { ok: true; minor: number } | { ok: false } {
  const r = parseStatementAmount(raw);
  return r.ok ? r : { ok: false };
}

/**
 * Find the table and read every transaction row. Returns null when no row in
 * the top of the grid looks like a header with a date and a money column.
 */
export function findTransactionTable(grid: readonly (readonly string[])[]): StatementTable | null {
  const headerIndex = findHeaderRow(grid);
  if (headerIndex === null) return null;
  const header = grid[headerIndex]!.map((h) => (h ?? "").replace(/\s+/g, " ").trim());
  const columns = mapColumns(header);
  const body = grid.slice(headerIndex + 1);

  // A "Debit/Credit" or "Type" column holding DR/CR is a direction flag, not an amount.
  if (columns.drcr === undefined && columns.amount !== undefined && (columns.debit === undefined || columns.credit === undefined)) {
    const flagCol = header.findIndex((_, i) => {
      if (Object.values(columns).includes(i)) return false;
      const values = body.map((r) => text(r, i)).filter(Boolean);
      return values.length >= 2 && values.every((v) => DRCR_VALUE.test(v));
    });
    if (flagCol >= 0) columns.drcr = flagCol;
  }
  if (columns.drcr !== undefined && columns.amount === undefined) {
    // A "Debit/Credit" header over numbers is the amount itself.
    const values = body.map((r) => text(r, columns.drcr)).filter(Boolean);
    if (values.length && values.every((v) => !DRCR_VALUE.test(v))) {
      columns.amount = columns.drcr;
      delete columns.drcr;
    }
  }

  const amountStyle: AmountStyle =
    columns.debit !== undefined && columns.credit !== undefined
      ? "split"
      : columns.amount !== undefined && columns.drcr !== undefined
        ? "drcr"
        : columns.amount !== undefined
          ? "signed"
          : "split";

  const dateSamples = body
    .map((r) => text(r, columns.date))
    .filter((v) => /\d/.test(v) && !ISO_LIKE.test(v))
    .slice(0, 300);
  const dateFormat = guessDateFormat(dateSamples);

  const rows: StatementRow[] = [];
  let openingBalanceMinor: number | null = null;
  // Wrapped narration attaches only to the row directly above it.
  let canContinue = false;
  let inFooter = false;

  body.forEach((cells, offset) => {
    const sourceRow = headerIndex + 1 + offset;
    if (isBlank(cells)) {
      canContinue = false;
      return;
    }
    const all = joined(cells);
    if (SEPARATOR.test(all)) return;
    if (headerScore(cells) > 0 && mapColumns(cells).date === columns.date) {
      canContinue = false;
      return;
    }

    const date = parseCellDate(text(cells, columns.date), dateFormat);
    const balanceText = text(cells, columns.balance);
    const balance = balanceText ? readAmount(balanceText) : null;
    const balanceMinor = balance?.ok ? balance.minor : null;
    const outText = text(cells, columns.debit);
    const inText = text(cells, columns.credit);
    const amountText = text(cells, columns.amount);
    const flagText = text(cells, columns.drcr);

    if (!date) {
      if (FOOTER.test(all)) {
        if (OPENING.test(all) && balanceMinor !== null && rows.length === 0) openingBalanceMinor = balanceMinor;
        inFooter = true;
        canContinue = false;
        return;
      }
      const hasMoney = [outText, inText, amountText].some((v) => {
        const a = v ? readAmount(v) : null;
        return a !== null && a.ok && a.minor !== 0;
      });
      const continuation = text(cells, columns.description) || all;
      if (canContinue && !inFooter && !hasMoney && !balanceText && rows.length > 0 && continuation) {
        const prev = rows[rows.length - 1]!;
        prev.description = `${prev.description} ${continuation}`.trim();
        return;
      }
      canContinue = false;
      return;
    }

    inFooter = false;
    const description = text(cells, columns.description).replace(/^[=+\-@\s]+/, "");
    const reference = text(cells, columns.reference).replace(/^[-–—\s]+$/, "");
    const unreadable: NonNullable<StatementRow["unreadable"]> = {};
    let outMinor = 0;
    let inMinor = 0;
    let signedMinor = 0;

    if (amountStyle === "split") {
      const o = outText ? readAmount(outText) : { ok: true as const, minor: 0 };
      const n = inText ? readAmount(inText) : { ok: true as const, minor: 0 };
      if (o.ok) outMinor = Math.abs(o.minor);
      else unreadable.out = outText;
      if (n.ok) inMinor = Math.abs(n.minor);
      else unreadable.in = inText;
    } else {
      const a = amountText ? readAmount(amountText) : { ok: true as const, minor: 0 };
      if (!a.ok) unreadable.amount = amountText;
      else if (amountStyle === "drcr") {
        const flag = flagText.toLowerCase();
        const out = flag ? flag.startsWith("d") : a.minor < 0;
        if (out) outMinor = Math.abs(a.minor);
        else inMinor = Math.abs(a.minor);
      } else {
        signedMinor = a.minor;
      }
    }

    const hasUnreadable = Object.keys(unreadable).length > 0;
    if (!hasUnreadable && outMinor === 0 && inMinor === 0 && signedMinor === 0) {
      // A dated row without money: "Opening balance", "B/F", or a narration-only line.
      if (OPENING.test(all) && balanceMinor !== null && rows.length === 0) openingBalanceMinor = balanceMinor;
      canContinue = false;
      return;
    }

    rows.push({
      sourceRow,
      date,
      description,
      reference,
      outMinor,
      inMinor,
      signedMinor,
      unreadable: hasUnreadable ? unreadable : null,
      balanceMinor,
    });
    canContinue = true;
  });

  return { headerIndex, header, columns, amountStyle, dateFormat, rows, openingBalanceMinor };
}
