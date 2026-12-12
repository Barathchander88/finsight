/**
 * One entry point for every statement file. Works out what the file is from
 * its first bytes (not just its name), reads it into a grid of cells, finds the
 * transaction table, and returns a normalised CSV for the import wizard plus a
 * short summary. Runs in the browser; nothing is uploaded here.
 */
import { MAX_CSV_BYTES, MAX_CSV_ROWS, parseCsvRecords, type Delimiter } from "@/lib/csv/csv";
import { StatementError } from "./errors";
import { type StatementSummary, summariseStatement, toNormalisedCsv } from "./normalise";
import { findTransactionTable } from "./table";

export const MAX_STATEMENT_BYTES = 10 * 1024 * 1024;
export const STATEMENT_ACCEPT = ".csv,.tsv,.txt,.xls,.xlsx,.pdf,text/csv,application/pdf";

export type StatementKind = "csv" | "excel" | "pdf";

export interface StatementResult {
  kind: StatementKind;
  /** CSV text for the import wizard (and the server). */
  csvText: string;
  /** False when a plain CSV was passed through unchanged because no statement header was found. */
  normalised: boolean;
  summary: StatementSummary | null;
}

export function detectKind(name: string, head: Uint8Array): StatementKind | null {
  const startsWith = (...bytes: number[]) => bytes.every((b, i) => head[i] === b);
  if (startsWith(0x25, 0x50, 0x44, 0x46)) return "pdf"; // %PDF
  if (startsWith(0x50, 0x4b, 0x03, 0x04)) return "excel"; // zip (xlsx)
  if (startsWith(0xd0, 0xcf, 0x11, 0xe0)) return "excel"; // OLE (legacy xls)
  const ext = /\.([a-z0-9]+)$/i.exec(name)?.[1]?.toLowerCase();
  if (ext === "pdf") return "pdf";
  if (ext === "xls" || ext === "xlsx") return "excel"; // HTML or text saved as .xls: SheetJS reads both
  if (!ext || ext === "csv" || ext === "tsv" || ext === "txt") return "csv";
  return null;
}

/** The delimiter used most on the busiest of the first lines (the preamble may have none). */
export function detectStatementDelimiter(text: string): Delimiter {
  const lines = text.replace(/^﻿/, "").split(/\r?\n/, 60);
  let best: Delimiter = ",";
  let bestCount = 0;
  for (const d of [",", ";", "\t"] as const) {
    const most = Math.max(0, ...lines.map((l) => l.split(d).length - 1));
    if (most > bestCount) {
      best = d;
      bestCount = most;
    }
  }
  return best;
}

function decodeText(bytes: Uint8Array): string {
  const utf8 = new TextDecoder("utf-8").decode(bytes);
  // Older bank exports are Windows-1252; too many replacement marks means it isn't UTF-8.
  const bad = (utf8.match(/�/g) ?? []).length;
  return bad > 3 ? new TextDecoder("windows-1252").decode(bytes) : utf8;
}

export interface ReadOptions {
  password?: string;
  /** Injected for tests; the browser loads the real readers lazily. */
  readers?: {
    excel?: (data: ArrayBuffer) => Promise<string[][]>;
    pdf?: (data: ArrayBuffer, password?: string) => Promise<string[][]>;
  };
}

export async function readStatement(name: string, data: ArrayBuffer, options: ReadOptions = {}): Promise<StatementResult> {
  const bytes = new Uint8Array(data);
  if (bytes.byteLength === 0) throw new StatementError("empty");
  const kind = detectKind(name, bytes.subarray(0, 8));
  if (!kind) throw new StatementError("unsupported");
  if (bytes.byteLength > (kind === "csv" ? MAX_CSV_BYTES : MAX_STATEMENT_BYTES)) throw new StatementError("too-large");

  let grid: string[][];
  let originalText: string | null = null;
  if (kind === "csv") {
    originalText = decodeText(bytes);
    grid = parseCsvRecords(originalText, detectStatementDelimiter(originalText), MAX_CSV_ROWS + 500);
  } else if (kind === "excel") {
    const read = options.readers?.excel ?? (await import("./read-excel")).readExcelGrid;
    grid = await read(data);
  } else {
    const read = options.readers?.pdf ?? (await import("./read-pdf")).readPdfGrid;
    grid = await read(data, options.password);
  }

  const table = findTransactionTable(grid);
  if (!table || table.rows.length === 0) {
    // A plain CSV the old way (header on line 1) still imports with manual matching.
    if (originalText !== null) return { kind, csvText: originalText, normalised: false, summary: null };
    throw new StatementError("no-table");
  }
  if (table.rows.length > MAX_CSV_ROWS) throw new StatementError("too-many-rows");
  return { kind, csvText: toNormalisedCsv(table), normalised: true, summary: summariseStatement(table) };
}
