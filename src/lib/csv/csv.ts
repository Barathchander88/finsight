/**
 * CSV reading and writing (RFC 4180), with no dependencies.
 *
 * Reading accepts commas, semicolons or tabs (detected from the header line),
 * quoted fields with embedded delimiters, quotes ("") and line breaks, CRLF or
 * LF line endings, and a UTF-8 byte-order mark.
 *
 * Writing quotes every field that needs it and neutralises spreadsheet formula
 * injection: a cell starting with = + − @ tab or CR is prefixed with an
 * apostrophe, so opening an export in Excel can never run a formula.
 */
export type Delimiter = "," | ";" | "\t";

export function detectDelimiter(text: string): Delimiter {
  const firstLine = text.replace(/^﻿/, "").split(/\r?\n/, 1)[0] ?? "";
  const counts: Array<[Delimiter, number]> = [",", ";", "\t"].map((d) => [d as Delimiter, firstLine.split(d).length - 1]);
  counts.sort((a, b) => b[1] - a[1]);
  return counts[0]![1] > 0 ? counts[0]![0] : ",";
}

export interface ParsedCsv {
  headers: string[];
  rows: string[][];
  delimiter: Delimiter;
}

export class CsvError extends Error {}

export const MAX_CSV_ROWS = 5000;
export const MAX_CSV_BYTES = 2 * 1024 * 1024;

export function parseCsv(input: string, delimiter: Delimiter = detectDelimiter(input)): ParsedCsv {
  const [headerRow, ...rows] = parseCsvRecords(input, delimiter, MAX_CSV_ROWS + 1);
  if (!headerRow) throw new CsvError("The file is empty.");
  const headers = headerRow.map((h, idx) => h.trim() || `Column ${idx + 1}`);
  return { headers, rows: rows.map((r) => headers.map((_, idx) => (r[idx] ?? "").trim())), delimiter };
}

/**
 * Every record of a delimited file as raw cells, without treating the first
 * line as a header. Bank statements put a preamble (name, address, account
 * number) above the table, so the statement reader finds the header itself.
 */
export function parseCsvRecords(input: string, delimiter: Delimiter = detectDelimiter(input), maxRecords = MAX_CSV_ROWS + 1): string[][] {
  const text = input.replace(/^﻿/, "");
  const records: string[][] = [];
  let field = "";
  let record: string[] = [];
  let inQuotes = false;
  let i = 0;
  const endField = () => {
    record.push(field);
    field = "";
  };
  const endRecord = () => {
    endField();
    if (!(record.length === 1 && record[0] === "")) records.push(record);
    record = [];
    if (records.length > maxRecords)
      throw new CsvError(`The file has more than ${MAX_CSV_ROWS.toLocaleString("en-IN")} rows. Split it and import each part.`);
  };

  while (i < text.length) {
    const ch = text[i]!;
    if (inQuotes) {
      if (ch === '"') {
        if (text[i + 1] === '"') {
          field += '"';
          i += 2;
          continue;
        }
        inQuotes = false;
        i += 1;
        continue;
      }
      field += ch;
      i += 1;
      continue;
    }
    if (ch === '"' && field === "") {
      inQuotes = true;
      i += 1;
      continue;
    }
    if (ch === delimiter) {
      endField();
      i += 1;
      continue;
    }
    if (ch === "\r") {
      endRecord();
      i += text[i + 1] === "\n" ? 2 : 1;
      continue;
    }
    if (ch === "\n") {
      endRecord();
      i += 1;
      continue;
    }
    field += ch;
    i += 1;
  }
  if (inQuotes) throw new CsvError("A quoted value is never closed. Check the file for a stray quote mark.");
  if (field !== "" || record.length > 0) endRecord();
  return records;
}

const FORMULA_START = /^[=+\-@\t\r]/;
const PLAIN_NUMBER = /^-?\d+(\.\d+)?$/;

export function csvCell(value: string | number | null | undefined): string {
  if (value === null || value === undefined) return "";
  let s = String(value);
  if (typeof value === "string" && FORMULA_START.test(s) && !PLAIN_NUMBER.test(s)) s = `'${s}`;
  return /[",\r\n]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s;
}

export function toCsv(headers: readonly string[], rows: ReadonlyArray<ReadonlyArray<string | number | null | undefined>>): string {
  const lines = [headers.map(csvCell).join(","), ...rows.map((r) => r.map(csvCell).join(","))];
  // BOM so Excel opens UTF-8 (₹, names in Indian scripts) correctly.
  return `﻿${lines.join("\r\n")}\r\n`;
}
