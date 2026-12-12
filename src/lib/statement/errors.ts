/** Why a statement file couldn't be read, in words for the person importing it. */
export type StatementErrorCode =
  "too-large" | "unsupported" | "empty" | "no-table" | "too-many-rows" | "password-required" | "password-wrong" | "scanned" | "unreadable";

const MESSAGES: Record<StatementErrorCode, string> = {
  "too-large":
    "This file is too large. CSV files can be up to 2 MB and Excel or PDF statements up to 10 MB. Download a shorter date range.",
  unsupported: "Choose a CSV, Excel (.xls or .xlsx) or PDF statement.",
  empty: "This file is empty.",
  "no-table":
    "FinSight couldn't find the transactions table in this file. Check it is a statement with Date, Description and Debit/Credit (or Amount) columns.",
  "too-many-rows": "This statement has more than 5,000 transactions. Download it in shorter date ranges and import each part.",
  "password-required": "This PDF is password-protected. Enter its password to open it.",
  "password-wrong": "That password didn't open the PDF. Check the bank's email for the format (often your date of birth or customer ID).",
  scanned: "This PDF is a scanned image, so it can't be read. Download the statement as Excel or CSV from your bank instead.",
  unreadable: "This file couldn't be read. If it is a PDF, try downloading the statement as Excel or CSV instead.",
};

export class StatementError extends Error {
  readonly code: StatementErrorCode;
  constructor(code: StatementErrorCode, message: string = MESSAGES[code]) {
    super(message);
    this.name = "StatementError";
    this.code = code;
  }
}
