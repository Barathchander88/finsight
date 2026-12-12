/**
 * Reads an Excel statement (.xlsx, legacy .xls, or the HTML-table ".xls" some
 * banks send) into a grid of cell text with SheetJS. Date cells become ISO
 * dates and number cells plain numbers, so neither depends on how the bank
 * formatted them. When a workbook has several sheets, the one with the most
 * date-like cells is the statement.
 */
import type * as XLSXTypes from "xlsx";
import { StatementError } from "./errors";

type Xlsx = typeof XLSXTypes;

const DATE_TEXT = /^\d{1,4}[-/.\s][\dA-Za-z]{1,9}[-/.\s]\d{2,4}/;

function pad(n: number): string {
  return String(n).padStart(2, "0");
}

function cellText(XLSX: Xlsx, cell: XLSXTypes.CellObject | undefined): string {
  if (!cell || cell.v === undefined || cell.v === null) return "";
  if (cell.t === "d" && cell.v instanceof Date) {
    const d = cell.v;
    return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
  }
  if (cell.t === "n" && typeof cell.v === "number") {
    if (cell.z && XLSX.SSF.is_date(cell.z)) {
      const p = XLSX.SSF.parse_date_code(cell.v);
      if (p && p.y >= 1990 && p.y <= 2100) return `${p.y}-${pad(p.m)}-${pad(p.d)}`;
    }
    return String(Math.round(cell.v * 100) / 100);
  }
  if (cell.t === "b") return cell.v ? "TRUE" : "FALSE";
  if (cell.t === "e") return "";
  return String(cell.w ?? cell.v).trim();
}

export function sheetToGrid(XLSX: Xlsx, sheet: XLSXTypes.WorkSheet): string[][] {
  const ref = sheet["!ref"];
  if (!ref) return [];
  const range = XLSX.utils.decode_range(ref);
  const grid: string[][] = [];
  const lastRow = Math.min(range.e.r, range.s.r + 20_000);
  const lastCol = Math.min(range.e.c, range.s.c + 60);
  for (let r = range.s.r; r <= lastRow; r += 1) {
    const row: string[] = [];
    for (let c = range.s.c; c <= lastCol; c += 1)
      row.push(cellText(XLSX, sheet[XLSX.utils.encode_cell({ r, c })] as XLSXTypes.CellObject | undefined));
    grid.push(row);
  }
  return grid;
}

function dateLikeCount(grid: readonly string[][]): number {
  let n = 0;
  for (const row of grid) for (const cell of row) if (DATE_TEXT.test(cell)) n += 1;
  return n;
}

export function workbookToGrid(XLSX: Xlsx, data: ArrayBuffer | Uint8Array): string[][] {
  let wb: XLSXTypes.WorkBook;
  try {
    // raw: text tables (HTML or CSV saved as .xls) keep their cells as written, so
    // "01-04-2026" is not guessed into a US date; typed .xlsx/.xls cells are unaffected.
    wb = XLSX.read(data, { type: "array", cellNF: true, cellDates: false, dense: false, raw: true });
  } catch {
    throw new StatementError("unreadable");
  }
  let best: string[][] = [];
  let bestScore = -1;
  for (const name of wb.SheetNames) {
    const sheet = wb.Sheets[name];
    if (!sheet) continue;
    const grid = sheetToGrid(XLSX, sheet);
    const score = dateLikeCount(grid);
    if (score > bestScore) {
      best = grid;
      bestScore = score;
    }
  }
  if (!best.length) throw new StatementError("empty");
  return best;
}

/** Browser entry: loads SheetJS only when an Excel file is chosen. */
export async function readExcelGrid(data: ArrayBuffer): Promise<string[][]> {
  const XLSX = await import("xlsx");
  return workbookToGrid(XLSX, data);
}
