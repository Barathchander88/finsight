import * as XLSX from "xlsx";
import { describe, expect, it } from "vitest";
import { groupLines, type PositionedText, pdfLinesToGrid } from "@/lib/statement/pdf-layout";
import { readStatement } from "@/lib/statement/read-file";
import { sheetToGrid, workbookToGrid } from "@/lib/statement/read-excel";
import { readPdfGrid } from "@/lib/statement/read-pdf";
import { findTransactionTable } from "@/lib/statement/table";
import { makePdf } from "../fixtures/statements/make-pdf";

/** Lay out words like a PDF: each entry is [text, x] on a line at height y of a page. */
function line(page: number, y: number, words: Array<[string, number]>, charWidth = 5): PositionedText[] {
  return words.map(([str, x]) => ({ page, str, x, y, width: str.length * charWidth, height: 9 }));
}

const HEADER: Array<[string, number]> = [
  ["Date", 30],
  ["Narration", 90],
  ["Chq./Ref.No.", 280],
  ["Withdrawal", 360],
  ["Amt.", 414],
  ["Deposit", 450],
  ["Amt.", 489],
  ["Closing", 520],
  ["Balance", 560],
];

describe("PDF text to table", () => {
  const items: PositionedText[] = [
    ...line(1, 800, [["TEST BANK LTD", 30]]),
    ...line(1, 785, [["Account No: 000000000000", 30]]),
    ...line(1, 740, HEADER),
    ...line(1, 720, [
      ["01/04/26", 30],
      ["SALARY ACME PVT LTD", 90],
      ["0000123", 280],
      ["50,000.00", 455],
      ["60,000.00", 530],
    ]),
    ...line(1, 706, [
      ["03/04/26", 30],
      ["UPI-NETFLIX-NETFLIX@BANK", 90],
      ["UPI0001", 280],
      ["649.00", 380],
      ["59,351.00", 530],
    ]),
    ...line(1, 696, [["-REF 000111 MONTHLY", 90]]),
    ...line(1, 60, [["Page 1 of 2", 280]]),
    // Page 2 repeats the bank name and the header.
    ...line(2, 800, [["TEST BANK LTD", 30]]),
    ...line(2, 740, HEADER),
    ...line(2, 720, [
      ["05/04/26", 30],
      ["NEFT DR-LANDLORD", 90],
      ["N0002", 280],
      ["15,000.00", 372],
      ["44,351.00", 530],
    ]),
    ...line(2, 690, [["STATEMENT SUMMARY", 30]]),
  ];

  it("groups words into lines and joins close words into chunks", () => {
    const lines = groupLines([...line(1, 100, [["Withdrawal", 10]]), { page: 1, str: "Amt.", x: 62, y: 100.6, width: 20, height: 9 }]);
    expect(lines).toHaveLength(1);
    expect(lines[0]!.chunks.map((c) => c.text)).toEqual(["Withdrawal Amt."]);
  });

  it("rebuilds the columns from the header and reads every page", () => {
    const { grid, headerFound } = pdfLinesToGrid(items);
    expect(headerFound).toBe(true);
    expect(grid[0]).toEqual(["Date", "Narration", "Chq./Ref.No.", "Withdrawal Amt.", "Deposit Amt.", "Closing Balance"]);
    const table = findTransactionTable(grid)!;
    expect(table.rows.map((r) => [r.date, r.outMinor, r.inMinor, r.balanceMinor])).toEqual([
      ["2026-04-01", 0, 5_000_000, 6_000_000],
      ["2026-04-03", 64_900, 0, 5_935_100],
      ["2026-04-05", 1_500_000, 0, 4_435_100],
    ]);
    expect(table.rows[1]!.description).toBe("UPI-NETFLIX-NETFLIX@BANK -REF 000111 MONTHLY");
    expect(table.rows[2]!.description).toBe("NEFT DR-LANDLORD");
  });

  it("reports when no header line exists", () => {
    const result = pdfLinesToGrid(line(1, 700, [["Just a letter", 30]]));
    expect(result.headerFound).toBe(false);
    expect(result.grid).toEqual([["Just a letter"]]);
  });
});

describe("Excel statements", () => {
  function workbookBytes(rows: unknown[][], extraSheet?: unknown[][]): Uint8Array {
    const wb = XLSX.utils.book_new();
    if (extraSheet) XLSX.utils.book_append_sheet(wb, XLSX.utils.aoa_to_sheet(extraSheet), "Notes");
    XLSX.utils.book_append_sheet(wb, XLSX.utils.aoa_to_sheet(rows, { cellDates: true }), "Statement");
    return new Uint8Array(XLSX.write(wb, { type: "array", bookType: "xlsx" }) as ArrayBuffer);
  }

  it("reads date cells as ISO dates and numbers as plain amounts, on the busiest sheet", () => {
    const bytes = workbookBytes(
      [
        ["Statement for TEST PERSON"],
        [],
        ["Txn Date", "Description", "Debit", "Credit", "Balance"],
        [new Date(Date.UTC(2026, 3, 2)), "SALARY", null, 50000, 60000],
        [new Date(Date.UTC(2026, 3, 4)), "SPOTIFY", 119, null, 59881],
        ["06/04/2026", "ATM", 2000.5, null, 57880.5],
      ],
      [["Read me"], ["Nothing here"]],
    );
    const grid = workbookToGrid(XLSX, bytes);
    expect(grid[3]!.slice(0, 5)).toEqual(["2026-04-02", "SALARY", "", "50000", "60000"]);
    const table = findTransactionTable(grid)!;
    expect(table.rows.map((r) => [r.date, r.outMinor, r.inMinor])).toEqual([
      ["2026-04-02", 0, 5_000_000],
      ["2026-04-04", 11_900, 0],
      ["2026-04-06", 200_050, 0],
    ]);
  });

  it("reads the HTML tables some banks save as .xls", () => {
    const html = `<html><body><table>
      <tr><td>Account statement</td></tr>
      <tr><th>Date</th><th>Particulars</th><th>Withdrawals</th><th>Deposits</th><th>Balance</th></tr>
      <tr><td>01-04-2026</td><td>OPENING BALANCE</td><td></td><td></td><td>1,000.00</td></tr>
      <tr><td>02-04-2026</td><td>UPI/AMAZON</td><td>250.00</td><td></td><td>750.00</td></tr>
    </table></body></html>`;
    const grid = workbookToGrid(XLSX, new TextEncoder().encode(html));
    const table = findTransactionTable(grid)!;
    expect(table.openingBalanceMinor).toBe(100_000);
    expect(table.rows).toHaveLength(1);
    expect(table.rows[0]).toMatchObject({ description: "UPI/AMAZON", outMinor: 25_000 });
  });

  it("returns an empty grid for an empty sheet", () => {
    expect(sheetToGrid(XLSX, {} as XLSX.WorkSheet)).toEqual([]);
  });
});

describe("real PDF files through pdf.js", () => {
  const words = (y: number, list: Array<[string, number]>) => list.map(([text, x]) => ({ text, x, y }));
  const header = (y: number) =>
    words(y, [
      ["Txn Date", 30],
      ["Description", 100],
      ["Debit", 330],
      ["Credit", 410],
      ["Balance", 490],
    ]);
  const pdf = makePdf([
    [
      ...words(800, [["TEST BANK - ACCOUNT STATEMENT", 30]]),
      ...words(785, [["Customer ID 00000000", 30]]),
      ...header(740),
      ...words(720, [
        ["02 Apr 2026", 30],
        ["NEFT ACME PVT LTD SALARY", 100],
        ["45,000.00", 410],
        ["55,000.00", 490],
      ]),
      ...words(706, [
        ["04 Apr 2026", 30],
        ["UPI/AMAZON PRIME/0001", 100],
        ["299.00", 330],
        ["54,701.00", 490],
      ]),
      ...words(696, [["MEMBERSHIP RENEWAL", 100]]),
    ],
    [
      ...header(740),
      ...words(720, [
        ["06 Apr 2026", 30],
        ["ATM CASH", 100],
        ["2,000.00", 330],
        ["52,701.00", 490],
      ]),
      ...words(700, [
        ["Closing Balance", 30],
        ["52,701.00", 490],
      ]),
    ],
  ]);

  it("reads a two-page statement end to end", async () => {
    const result = await readStatement("statement.pdf", pdf.buffer as ArrayBuffer);
    expect(result.kind).toBe("pdf");
    expect(result.summary).toMatchObject({ transactions: 3, from: "2026-04-02", to: "2026-04-06", balance: { status: "ok" } });
    expect(result.csvText).toContain("UPI/AMAZON PRIME/0001 MEMBERSHIP RENEWAL");
  });

  it("opens password-protected statements only with the right password", async () => {
    const locked = makePdf(
      [
        [
          ...header(740),
          ...words(720, [
            ["02 Apr 2026", 30],
            ["SALARY", 100],
            ["100.00", 410],
            ["100.00", 490],
          ]),
        ],
      ],
      "01011990",
    );
    const data = () => locked.slice().buffer as ArrayBuffer;
    await expect(readPdfGrid(data())).rejects.toMatchObject({ code: "password-required" });
    await expect(readPdfGrid(data(), "wrong")).rejects.toMatchObject({ code: "password-wrong" });
    const grid = await readPdfGrid(data(), "01011990");
    expect(findTransactionTable(grid)!.rows[0]).toMatchObject({ date: "2026-04-02", inMinor: 10_000 });
  });

  it("explains scanned PDFs, broken files and PDFs without a table", async () => {
    await expect(readPdfGrid(makePdf([[]]).buffer as ArrayBuffer)).rejects.toMatchObject({ code: "scanned" });
    await expect(readPdfGrid(new TextEncoder().encode("%PDF-1.4 not really").buffer as ArrayBuffer)).rejects.toMatchObject({
      code: "unreadable",
    });
    await expect(readPdfGrid(makePdf([words(700, [["Dear customer, thank you.", 30]])]).buffer as ArrayBuffer)).rejects.toMatchObject({
      code: "no-table",
    });
  });
});
