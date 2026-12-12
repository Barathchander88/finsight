import { describe, expect, it } from "vitest";
import { CsvError, csvCell, detectDelimiter, parseCsv, toCsv } from "@/lib/csv/csv";
import { guessDateFormat, guessMapping, parseStatementAmount, parseStatementDate, summariseImport, validateRows } from "@/lib/csv/import";
import type { IsoDate } from "@/lib/finance/dates";

describe("parseCsv", () => {
  it("handles quotes, embedded delimiters, CRLF and a byte-order mark", () => {
    const parsed = parseCsv('﻿Date,Narration,Amount\r\n01/12/2026,"Swiggy, Bengaluru",-450.00\r\n02/12/2026,"He said ""hi""",1200\r\n');
    expect(parsed.headers).toEqual(["Date", "Narration", "Amount"]);
    expect(parsed.rows).toEqual([
      ["01/12/2026", "Swiggy, Bengaluru", "-450.00"],
      ["02/12/2026", 'He said "hi"', "1200"],
    ]);
  });

  it("detects semicolons and tabs, keeps multi-line fields, pads short rows", () => {
    expect(detectDelimiter("a;b;c\n1;2;3")).toBe(";");
    expect(detectDelimiter("a\tb\n1\t2")).toBe("\t");
    expect(parseCsv('a;b\n"line one\nline two";2\n3').rows).toEqual([
      ["line one\nline two", "2"],
      ["3", ""],
    ]);
  });

  it("rejects an unclosed quote and an empty file", () => {
    expect(() => parseCsv('a,b\n"oops,1')).toThrow(CsvError);
    expect(() => parseCsv("")).toThrow(CsvError);
  });
});

describe("CSV export", () => {
  it("quotes when needed and neutralises formulas, but not plain numbers", () => {
    expect(csvCell('say "hi", ok')).toBe('"say ""hi"", ok"');
    expect(csvCell("=HYPERLINK(1)")).toBe("'=HYPERLINK(1)");
    expect(csvCell("@cmd")).toBe("'@cmd");
    expect(csvCell("-450.00")).toBe("-450.00");
    expect(csvCell(-45000)).toBe("-45000");
    expect(toCsv(["a"], [["x"]])).toBe("﻿a\r\nx\r\n");
  });
});

describe("statement dates and amounts", () => {
  it("parses each supported date format and rejects impossible dates", () => {
    expect(parseStatementDate("05/12/2026", "DD/MM/YYYY")).toBe("2026-12-05");
    expect(parseStatementDate("12/05/2026", "MM/DD/YYYY")).toBe("2026-12-05");
    expect(parseStatementDate("2026-12-05", "YYYY-MM-DD")).toBe("2026-12-05");
    expect(parseStatementDate("5 Dec 2026", "D MMM YYYY")).toBe("2026-12-05");
    expect(parseStatementDate("05-Sept-26", "D MMM YYYY")).toBe("2026-09-05");
    expect(parseStatementDate("05/12/26 10:15", "DD/MM/YYYY")).toBe("2026-12-05");
    expect(parseStatementDate("31/02/2026", "DD/MM/YYYY")).toBeNull();
    expect(parseStatementDate("tomorrow", "DD/MM/YYYY")).toBeNull();
  });

  it("guesses day-first for Indian statements", () => {
    expect(guessDateFormat(["01/12/2026", "25/11/2026"])).toBe("DD/MM/YYYY");
    expect(guessDateFormat(["12/25/2026"])).toBe("MM/DD/YYYY");
    expect(guessDateFormat(["2026-12-01"])).toBe("YYYY-MM-DD");
    expect(guessDateFormat(["01-Dec-2026"])).toBe("D MMM YYYY");
  });

  it("parses rupee amounts in the forms banks use", () => {
    expect(parseStatementAmount("₹1,23,456.50")).toEqual({ ok: true, minor: 12_345_650 });
    expect(parseStatementAmount("(500.00)")).toEqual({ ok: true, minor: -50_000 });
    expect(parseStatementAmount("500 Dr")).toEqual({ ok: true, minor: -50_000 });
    expect(parseStatementAmount("500 Cr")).toEqual({ ok: true, minor: 50_000 });
    expect(parseStatementAmount("Rs. -75")).toEqual({ ok: true, minor: -7_500 });
    expect(parseStatementAmount("")).toEqual({ ok: true, minor: 0 });
    expect(parseStatementAmount("12.345").ok).toBe(false);
  });
});

describe("import validation", () => {
  const headers = ["Txn Date", "Description", "Withdrawal Amt", "Deposit Amt", "Ref No"];
  const rows = [
    ["01/12/2026", "SALARY ACME", "", "28,000.00", "R1"],
    ["03/12/2026", "Swiggy", "450.00", "", "R2"],
    ["03/12/2026", "Swiggy", "450.00", "", "R3"],
    ["04/12/2026", "Amazon refund", "", "1,299.00", "R4"],
    ["31/13/2026", "Bad date", "10", "", "R5"],
    ["05/12/2026", "Both", "10", "10", "R6"],
    ["20/12/2026", "Future", "10", "", "R7"],
    ["06/12/2026", "BigBasket", "2,400.00", "", "R8"],
  ];
  const mapping = guessMapping(headers, rows);

  it("finds debit/credit columns, the reference and the date format", () => {
    expect(mapping).toMatchObject({
      date: 0,
      description: 1,
      amountMode: "split",
      debit: 2,
      credit: 3,
      reference: 4,
      dateFormat: "DD/MM/YYYY",
    });
  });

  it("validates, types and de-duplicates rows", () => {
    const result = validateRows(rows, {
      mapping,
      accountId: "acc",
      accountNature: "asset",
      categories: [{ id: "c-food", name: "Groceries", type: "expense" }],
      today: "2026-12-11" as IsoDate,
      existing: [
        {
          accountId: "acc",
          date: "2026-12-06" as IsoDate,
          amountMinor: 240_000,
          accountDeltaMinor: -240_000,
          title: "Big Basket",
          externalReference: null,
          deleted: false,
        },
      ],
    });
    expect(result.map((r) => [r.line, r.type, r.amountMinor, r.duplicate, r.include, r.errors.length])).toEqual([
      [2, "income", 2_800_000, null, true, 0],
      [3, "expense", 45_000, null, true, 0],
      [4, "expense", 45_000, "in-file", false, 0],
      [5, "refund", 129_900, null, true, 0],
      [6, "expense", 1_000, null, false, 1],
      [7, "expense", 0, null, false, 1],
      [8, "expense", 1_000, null, false, 1],
      [9, "expense", 240_000, "already-recorded", false, 0],
    ]);
    expect(result[4]!.errors[0]).toContain("is not a DD/MM/YYYY date");
    expect(result[6]!.errors[0]).toBe("Date is in the future");
    const summary = summariseImport(result);
    expect(summary).toMatchObject({
      total: 8,
      valid: 5,
      invalid: 3,
      duplicates: 2,
      selected: 3,
      inflowMinor: 2_929_900,
      outflowMinor: 45_000,
    });
  });

  it("supports one signed amount column either way round", () => {
    const signed = guessMapping(["Date", "Details", "Amount"], [["2026-12-01", "Tea", "-20"]]);
    expect(signed.amountMode).toBe("signed");
    const opts = { accountId: "a", accountNature: "asset" as const, categories: [], today: "2026-12-11" as IsoDate, existing: [] };
    expect(validateRows([["2026-12-01", "Tea", "-20"]], { ...opts, mapping: signed })[0]).toMatchObject({
      type: "expense",
      amountMinor: 2_000,
    });
    expect(validateRows([["2026-12-01", "Tea", "20"]], { ...opts, mapping: { ...signed, outflowSign: "positive" } })[0]).toMatchObject({
      type: "expense",
    });
  });
});
