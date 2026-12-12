import { describe, expect, it } from "vitest";
import { parseCsv, parseCsvRecords } from "@/lib/csv/csv";
import { guessMapping, parseStatementAmount, parseStatementDate, validateRows } from "@/lib/csv/import";
import { toIsoDate } from "@/lib/finance/dates";
import { checkRunningBalance } from "@/lib/statement/balance";
import { classifyHeader, cleanHeader, headerScore, mapColumns } from "@/lib/statement/columns";
import { StatementError } from "@/lib/statement/errors";
import { plainAmount, summariseStatement, toNormalisedCsv } from "@/lib/statement/normalise";
import { detectKind, detectStatementDelimiter, readStatement } from "@/lib/statement/read-file";
import { findHeaderRow, findTransactionTable, parseCellDate, type StatementTable } from "@/lib/statement/table";
import { AXIS_CSV, HDFC_CSV, ICICI_CSV, KOTAK_CSV, NEWEST_FIRST_SIGNED_CSV, SBI_CSV } from "../fixtures/statements/banks";

const gridOf = (text: string) => parseCsvRecords(text, detectStatementDelimiter(text));
const tableOf = (text: string) => {
  const t = findTransactionTable(gridOf(text));
  if (!t) throw new Error("no table");
  return t;
};
const enc = (s: string) => new TextEncoder().encode(s).buffer as ArrayBuffer;

describe("column recognition", () => {
  it.each([
    ["  Date   ", "date"],
    ["Txn Date", "date"],
    ["Tran Date", "date"],
    ["Transaction Date", "date"],
    ["Txn Posted Date", "date"],
    ["Value Dt", "valueDate"],
    ["Value Date", "valueDate"],
    ["Narration", "description"],
    ["PARTICULARS", "description"],
    ["Transaction Remarks", "description"],
    ["Chq./Ref.No.", "reference"],
    ["Ref No./Cheque No.", "reference"],
    ["CHQNO", "reference"],
    ["Withdrawal Amt.", "debit"],
    ["Withdrawal Amount (INR )", "debit"],
    ["DR", "debit"],
    ["Deposit Amt.", "credit"],
    ["CR", "credit"],
    ["Amount", "amount"],
    ["Amount (in Rs.)", "amount"],
    ["Dr / Cr", "drcr"],
    ["Closing Balance", "balance"],
    ["Balance (INR )", "balance"],
    ["BAL", "balance"],
    ["Sl. No.", "serial"],
    ["S No.", "serial"],
    ["SOL", "other"],
    ["", "other"],
  ])("%s → %s", (header, role) => {
    expect(classifyHeader(header)).toBe(role);
  });

  it("cleans currency suffixes and dots", () => {
    expect(cleanHeader("Balance (₹)")).toBe("balance");
    expect(cleanHeader("Amount in Rs.")).toBe("amount");
  });

  it("uses the value date when there is no transaction date", () => {
    expect(mapColumns(["Value Date", "Narration", "Debit", "Credit"]).date).toBe(0);
  });

  it("scores a header only with a date and a money column", () => {
    expect(headerScore(["Date", "Narration", "Debit", "Credit", "Balance"])).toBe(5);
    expect(headerScore(["Date", "Narration", "Remarks"])).toBe(0);
    expect(headerScore(["Narration", "Debit", "Credit"])).toBe(0);
    expect(headerScore(["Date", "Amount"])).toBe(0);
  });
});

describe("amounts and dates", () => {
  it.each([
    ["1,23,456.00", 12_345_600],
    ["1,234.00 Dr", -123_400],
    ["(500.00)", -50_000],
    ["60,000.00(Cr)", 6_000_000],
    ["1,200.00 (Dr)", -120_000],
    ["₹ 99.50", 9_950],
  ])("parses %s", (raw, minor) => {
    expect(parseStatementAmount(raw)).toEqual({ ok: true, minor });
  });

  it("reads Indian date layouts", () => {
    expect(parseStatementDate("05-12-2026", "DD/MM/YYYY")).toBe("2026-12-05");
    expect(parseStatementDate("05/12/26", "DD/MM/YYYY")).toBe("2026-12-05");
    expect(parseStatementDate("05.12.2026", "DD/MM/YYYY")).toBe("2026-12-05");
    expect(parseStatementDate("05-Dec-2026", "D MMM YYYY")).toBe("2026-12-05");
    expect(parseStatementDate("05-Dec-26", "D MMM YYYY")).toBe("2026-12-05");
    expect(parseStatementDate("5 Dec 2026", "D MMM YYYY")).toBe("2026-12-05");
  });

  it("reads ISO cells whatever the statement's format", () => {
    expect(parseCellDate("2026-04-01", "DD/MM/YYYY")).toBe("2026-04-01");
    expect(parseCellDate("2026-04-01T00:00:00", "D MMM YYYY")).toBe("2026-04-01");
    expect(parseCellDate("", "DD/MM/YYYY")).toBeNull();
    expect(parseCellDate("Opening", "DD/MM/YYYY")).toBeNull();
  });

  it("formats paise as plain decimals", () => {
    expect(plainAmount(123_456)).toBe("1234.56");
    expect(plainAmount(-5)).toBe("-0.05");
    expect(plainAmount(0)).toBe("0.00");
  });
});

describe("finding the table in bank layouts", () => {
  it("HDFC: skips the preamble, asterisk rows and summary, joins wrapped narration", () => {
    const t = tableOf(HDFC_CSV);
    expect(t.header[0]).toBe("Date");
    expect(t.amountStyle).toBe("split");
    expect(t.rows.map((r) => r.date)).toEqual(["2026-04-01", "2026-04-03", "2026-04-05", "2026-04-10"]);
    expect(t.rows[0]).toMatchObject({ inMinor: 5_000_000, outMinor: 0, reference: "0000123456", balanceMinor: 6_000_000 });
    expect(t.rows[2]!.description).toBe("NEFT DR-HDFC0000001-TEST LANDLORD- RENT APRIL FLAT 4B");
    expect(summariseStatement(t).balance).toMatchObject({ status: "ok", order: "oldest-first" });
  });

  it("SBI: tab separated, D MMM YYYY dates, key/value preamble", () => {
    const t = tableOf(SBI_CSV);
    expect(t.dateFormat).toBe("D MMM YYYY");
    expect(t.rows).toHaveLength(3);
    expect(t.rows[1]).toMatchObject({ date: "2026-04-04", outMinor: 11_900, description: "TO TRANSFER-UPI/DR/000111/SPOTIFY" });
    expect(summariseStatement(t)).toMatchObject({ transactions: 3, from: "2026-04-02", to: "2026-04-06", balance: { status: "ok" } });
  });

  it("ICICI: picks the transaction date over the value date and drops the legend", () => {
    const t = tableOf(ICICI_CSV);
    expect(t.columns.date).toBe(3);
    expect(t.columns.valueDate).toBe(2);
    expect(t.rows).toHaveLength(3);
    expect(t.rows[2]).toMatchObject({ date: "2026-04-15", outMinor: 29_900, reference: "" });
    expect(summariseStatement(t).balance.status).toBe("ok");
  });

  it("Axis: short headers, a dated opening balance row checked against the first entry", () => {
    const t = tableOf(AXIS_CSV);
    expect(t.openingBalanceMinor).toBe(500_000);
    expect(t.rows.map((r) => r.description)).toEqual([
      "UPI/P2A/000111/MOTHER/Family",
      "NEFT/ACME PVT LTD/SALARY",
      "ECS/LIC OF INDIA/PREMIUM",
    ]);
    expect(checkRunningBalance(t)).toMatchObject({ status: "ok", compared: 3 });
  });

  it("Kotak: one amount column with a Dr / Cr flag", () => {
    const t = tableOf(KOTAK_CSV);
    expect(t.amountStyle).toBe("drcr");
    expect(t.rows.map((r) => [r.inMinor, r.outMinor])).toEqual([
      [5_500_000, 0],
      [0, 64_900],
      [0, 2_150_000],
    ]);
    expect(t.rows[0]!.balanceMinor).toBe(6_500_000);
    expect(summariseStatement(t).balance.status).toBe("ok");
  });

  it("newest-first statements with a signed amount column", () => {
    const t = tableOf(NEWEST_FIRST_SIGNED_CSV);
    expect(t.amountStyle).toBe("signed");
    expect(t.rows[0]!.signedMinor).toBe(-45_000);
    expect(checkRunningBalance(t)).toMatchObject({ status: "ok", order: "newest-first" });
  });

  it("finds a Dr/Cr flag column by its values and treats a numeric Debit/Credit column as the amount", () => {
    const flagged = findTransactionTable([
      ["Date", "Details", "Amount", "Type", "Balance"],
      ["01/04/2026", "SALARY", "1000.00", "CR", "1000.00"],
      ["02/04/2026", "RENT", "400.00", "DR", "600.00"],
    ])!;
    expect(flagged.amountStyle).toBe("drcr");
    expect(flagged.rows[1]!.outMinor).toBe(40_000);

    const numeric = findTransactionTable([
      ["Date", "Description", "Debit/Credit"],
      ["01/04/2026", "SALARY", "1000.00"],
      ["02/04/2026", "RENT", "-400.00"],
    ])!;
    expect(numeric.amountStyle).toBe("signed");
    expect(numeric.rows.map((r) => r.signedMinor)).toEqual([100_000, -40_000]);
  });

  it("skips repeated headers, keeps unreadable amounts for the preview, ignores money-less rows", () => {
    const t = findTransactionTable([
      ["Date", "Narration", "Debit", "Credit", "Balance"],
      ["01/04/2026", "A", "10.00", "", "90.00"],
      ["Date", "Narration", "Debit", "Credit", "Balance"],
      ["02/04/2026", "B", "abc", "", ""],
      ["03/04/2026", "Interest note only", "", "", ""],
      ["", "", "", "", ""],
      ["orphan text after a blank row", "", "", "", ""],
    ])!;
    expect(t.rows).toHaveLength(2);
    expect(t.rows[1]!.unreadable).toEqual({ out: "abc" });
    expect(t.rows[0]!.description).toBe("A");
  });

  it("returns null when nothing looks like a statement header", () => {
    expect(
      findHeaderRow([
        ["Name", "Email"],
        ["A", "b@c"],
      ]),
    ).toBeNull();
    expect(findTransactionTable([["just text"]])).toBeNull();
  });
});

describe("normalised CSV", () => {
  it("is mapped by the existing column guesser and validates cleanly", () => {
    const csv = parseCsv(toNormalisedCsv(tableOf(KOTAK_CSV)));
    expect(csv.headers).toEqual(["Date", "Description", "Reference", "Withdrawal", "Deposit", "Balance"]);
    const mapping = guessMapping(csv.headers, csv.rows);
    expect(mapping).toMatchObject({
      date: 0,
      description: 1,
      reference: 2,
      amountMode: "split",
      debit: 3,
      credit: 4,
      dateFormat: "YYYY-MM-DD",
    });
    const rows = validateRows(csv.rows, {
      mapping,
      accountId: "acc",
      existing: [],
      accountNature: "asset",
      categories: [],
      today: toIsoDate("2026-12-11"),
    });
    expect(rows.every((r) => r.errors.length === 0)).toBe(true);
    expect(rows.map((r) => [r.type, r.amountMinor])).toEqual([
      ["income", 5_500_000],
      ["expense", 64_900],
      ["expense", 2_150_000],
    ]);
  });

  it("keeps a signed Amount column so the user can still choose the outflow sign", () => {
    const csv = parseCsv(toNormalisedCsv(tableOf(NEWEST_FIRST_SIGNED_CSV)));
    expect(csv.headers).toEqual(["Date", "Description", "Reference", "Amount", "Balance"]);
    expect(csv.rows[0]).toEqual(["2026-04-20", "SWIGGY ORDER", "", "-450.00", "9100.00"]);
    expect(guessMapping(csv.headers, csv.rows)).toMatchObject({ amountMode: "signed", amount: 3 });
  });

  it("passes unreadable amounts through so the preview reports them", () => {
    const t = findTransactionTable([
      ["Date", "Narration", "Debit", "Credit"],
      ["01/04/2026", "A", "12x", ""],
    ])!;
    const csv = parseCsv(toNormalisedCsv(t));
    expect(csv.rows[0]![3]).toBe("12x");
    expect(csv.headers).not.toContain("Balance");
  });
});

describe("running balance check", () => {
  const base = (rows: Array<[number, number, number | null]>): Pick<StatementTable, "rows" | "openingBalanceMinor"> => ({
    openingBalanceMinor: null,
    rows: rows.map(([out, inn, bal], i) => ({
      sourceRow: i,
      date: toIsoDate("2026-04-01"),
      description: "x",
      reference: "",
      outMinor: out,
      inMinor: inn,
      signedMinor: 0,
      unreadable: null,
      balanceMinor: bal,
    })),
  });

  it("flags the row whose balance doesn't follow", () => {
    const check = checkRunningBalance(
      base([
        [0, 1000, 1000],
        [100, 0, 900],
        [60, 0, 850],
        [50, 0, 800],
        [50, 0, 750],
        [10, 0, 740],
        [10, 0, 730],
      ]),
    );
    expect(check).toMatchObject({ status: "mismatch", order: "oldest-first", mismatchLines: [4] });
  });

  it("handles card statements where the balance owed rises with spending", () => {
    expect(
      checkRunningBalance(
        base([
          [500, 0, 500],
          [200, 0, 700],
          [0, 700, 0],
        ]),
      ),
    ).toMatchObject({ status: "ok" });
  });

  it("gives up rather than flooding warnings when the column isn't a running balance", () => {
    expect(
      checkRunningBalance(
        base([
          [1, 0, 5],
          [1, 0, 50],
          [1, 0, 7],
          [1, 0, 900],
          [1, 0, 3],
        ]),
      ).status,
    ).toBe("unchecked");
    expect(checkRunningBalance(base([[1, 0, 5]])).status).toBe("unchecked");
    expect(
      checkRunningBalance(
        base([
          [1, 0, null],
          [1, 0, null],
          [1, 0, 3],
        ]),
      ).status,
    ).toBe("unchecked");
  });

  it("checks the first row against a printed opening balance", () => {
    const t = {
      ...base([
        [100, 0, 800],
        [50, 0, 750],
        [25, 0, 725],
      ]),
      openingBalanceMinor: 1000,
    };
    expect(checkRunningBalance(t)).toMatchObject({ status: "mismatch", mismatchLines: [2] });
  });
});

describe("reading a statement file", () => {
  it("recognises files by their first bytes", () => {
    expect(detectKind("x.bin", new Uint8Array([0x25, 0x50, 0x44, 0x46]))).toBe("pdf");
    expect(detectKind("x.bin", new Uint8Array([0x50, 0x4b, 0x03, 0x04]))).toBe("excel");
    expect(detectKind("x.bin", new Uint8Array([0xd0, 0xcf, 0x11, 0xe0]))).toBe("excel");
    expect(detectKind("statement.xls", new Uint8Array([0x3c, 0x68]))).toBe("excel");
    expect(detectKind("statement.PDF", new Uint8Array([0]))).toBe("pdf");
    expect(detectKind("statement.csv", new Uint8Array([0x44]))).toBe("csv");
    expect(detectKind("statement", new Uint8Array([0x44]))).toBe("csv");
    expect(detectKind("photo.jpg", new Uint8Array([0xff, 0xd8]))).toBeNull();
  });

  it("picks the delimiter from the busiest early line", () => {
    expect(detectStatementDelimiter("Name\nDate;Narration;Debit;Credit\n")).toBe(";");
    expect(detectStatementDelimiter(SBI_CSV)).toBe("\t");
    expect(detectStatementDelimiter("plain")).toBe(",");
  });

  it("normalises a bank CSV and summarises it", async () => {
    const result = await readStatement("hdfc.csv", enc(HDFC_CSV));
    expect(result).toMatchObject({ kind: "csv", normalised: true, summary: { transactions: 4, balance: { status: "ok" } } });
    expect(parseCsv(result.csvText).rows).toHaveLength(4);
  });

  it("passes a plain CSV without a statement header through unchanged", async () => {
    const text = "When,What,How much\n2026-04-01,Tea,-20\n";
    const result = await readStatement("own.csv", enc(text));
    expect(result).toEqual({ kind: "csv", csvText: text, normalised: false, summary: null });
  });

  it("uses the Excel and PDF readers it is given", async () => {
    const grid = gridOf(AXIS_CSV);
    const xl = await readStatement("axis.xlsx", new Uint8Array([0x50, 0x4b, 0x03, 0x04, 0]).buffer, {
      readers: { excel: async () => grid },
    });
    expect(xl).toMatchObject({ kind: "excel", normalised: true, summary: { transactions: 3 } });

    let seenPassword: string | undefined;
    const pdf = await readStatement("axis.pdf", new Uint8Array([0x25, 0x50, 0x44, 0x46]).buffer, {
      password: "01011990",
      readers: {
        pdf: async (_d, pw) => {
          seenPassword = pw;
          return grid;
        },
      },
    });
    expect(pdf.kind).toBe("pdf");
    expect(seenPassword).toBe("01011990");
  });

  it("explains files it can't use", async () => {
    await expect(readStatement("a.csv", new ArrayBuffer(0))).rejects.toMatchObject({ code: "empty" });
    await expect(readStatement("a.jpg", new Uint8Array([0xff, 0xd8, 0xff]).buffer)).rejects.toMatchObject({ code: "unsupported" });
    await expect(readStatement("a.csv", new Uint8Array(2 * 1024 * 1024 + 1).fill(65).buffer)).rejects.toMatchObject({ code: "too-large" });
    await expect(
      readStatement("a.xlsx", new Uint8Array([0x50, 0x4b, 0x03, 0x04]).buffer, { readers: { excel: async () => [["Name", "Email"]] } }),
    ).rejects.toBeInstanceOf(StatementError);
  });

  it("decodes Windows-1252 exports", async () => {
    const latin = new Uint8Array([
      ...new TextEncoder().encode("Date,Narration,Debit,Credit\n01/04/2026,CAF"),
      0xe9,
      0xe9,
      0xe9,
      0xe9,
      ...new TextEncoder().encode(",10.00,\n"),
    ]);
    const result = await readStatement("old.csv", latin.buffer);
    expect(parseCsv(result.csvText).rows[0]![1]).toBe("CAFéééé");
  });
});
