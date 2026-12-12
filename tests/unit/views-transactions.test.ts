/** Transactions module view model, on the PRD §32 sample data (11 Dec 2026). */
import { describe, expect, it } from "vitest";
import { parseCsv } from "@/lib/csv/csv";
import { demoCategoryId as cat, demoWorkspace } from "@/lib/dev/demo-data";
import type { IsoDate } from "@/lib/finance/dates";
import { parseTransactionFilters } from "@/lib/transactions/query";
import { importRequestSchema, selectRows } from "@/lib/validation/import";
import {
  exportFilename,
  exportRows,
  EXPORT_HEADERS,
  filteredTotals,
  flowEffect,
  transactionInitial,
  transactionsPage,
  transferInitial,
} from "@/lib/views/transactions";

const today = "2026-12-11" as IsoDate;
const w = demoWorkspace(today);

describe("transactionsPage", () => {
  it("totals December: posted income and refunds in, expenses out, transfers not counted", () => {
    const m = transactionsPage(w, { from: "2026-12-01", to: "2026-12-31" });
    expect(m.totals.inMinor).toBe(3_300_000); // salary 28,000 + freelance 5,000
    expect(m.totals.outMinor).toBe(1_620_000);
    expect(m.totals.netMinor).toBe(1_680_000);
    expect(m.totals.pending).toBe(1); // the Amazon order
    expect(m.totals.movements).toBeGreaterThanOrEqual(2); // the card bill's two legs
    expect(m.empty).toBe(false);
  });

  it("filters by category including sub-categories and paginates", () => {
    const food = transactionsPage(w, { category: cat("food"), from: "2026-12-01", to: "2026-12-31" });
    expect(food.totals.outMinor).toBe(400_000);
    const all = transactionsPage(w, { size: "25", page: "2" });
    expect(all.page.page).toBe(2);
    expect(all.page.rows.length).toBeLessThanOrEqual(25);
  });

  it("finds both legs of every transfer on the page", () => {
    const m = transactionsPage(w, { type: "transfer" });
    const groups = new Set(m.page.rows.map((t) => t.transferGroupId));
    for (const g of groups) {
      const pair = m.transfers[g!];
      expect(pair?.fromAccountId).toBe("acc-primary");
      expect(pair?.toAccountId).toBe("acc-card");
    }
  });
});

describe("form values", () => {
  it("edits an expense with its amount as a decimal string", () => {
    const rent = w.transactions.find((t) => t.title.startsWith("Rent") && t.date >= "2026-12-01")!;
    const v = transactionInitial(rent, "asset");
    expect(v.amount).toBe("6700.00");
    expect(v.type).toBe("expense");
    expect(v.direction).toBe("decrease");
  });

  it("reads a transfer's direction from card and bank legs", () => {
    const leg = w.transactions.find((t) => t.type === "transfer" && t.date === "2026-12-09")!;
    expect(transferInitial(w, leg.transferGroupId!)).toMatchObject({
      fromAccountId: "acc-primary",
      toAccountId: "acc-card",
      amount: "5000.00",
    });
    expect(transferInitial(w, "missing")).toBeNull();
  });

  it("shows card purchases as money out", () => {
    expect(flowEffect({ accountDeltaMinor: 500 }, "liability")).toBe(-500);
    expect(flowEffect({ accountDeltaMinor: 500 }, "asset")).toBe(500);
  });
});

describe("export", () => {
  it("writes the filtered set with exact decimal amounts", () => {
    const filters = parseTransactionFilters({ category: cat("housing"), from: "2026-12-01", to: "2026-12-31" });
    const rows = exportRows(w, filters);
    expect(rows.length).toBeGreaterThan(0);
    expect(rows[0]).toHaveLength(EXPORT_HEADERS.length);
    expect(rows.every((r) => r[5]!.startsWith("Housing"))).toBe(true);
    expect(rows.find((r) => r[1]!.startsWith("Rent"))?.[6]).toBe("6700.00");
    expect(exportFilename("2026-12-11", filters)).toBe("finsight-transactions-2026-12-01-to-2026-12-31-2026-12-11.csv");
  });

  it("totals an empty set as zero", () => {
    expect(filteredTotals([])).toEqual({ count: 0, inMinor: 0, outMinor: 0, netMinor: 0, pending: 0, movements: 0 });
  });
});

describe("import request", () => {
  const mapping = {
    date: 0,
    description: 1,
    amountMode: "signed",
    amount: 2,
    debit: null,
    credit: null,
    reference: null,
    category: null,
    dateFormat: "DD/MM/YYYY",
    outflowSign: "negative",
  } as const;
  const base = {
    accountId: "6f0b7c1e-8a4d-4b1e-9c55-2d3f4a5b6c7d",
    filename: "s.csv",
    csv: "Date,Narration,Amount\n01/12/2026,Tea,-20\n",
    mapping,
  };

  it("accepts a well-formed request and rejects a missing amount column", () => {
    expect(importRequestSchema.safeParse(base).success).toBe(true);
    expect(importRequestSchema.safeParse({ ...base, mapping: { ...mapping, amount: null } }).success).toBe(false);
    expect(importRequestSchema.safeParse({ ...base, accountId: "acc-1" }).success).toBe(false);
  });

  it("imports valid rows, skips unticked ones, and only takes duplicates when ticked", () => {
    const rows = [
      { line: 2, include: true, errors: [], duplicate: null },
      { line: 3, include: true, errors: [], duplicate: null },
      { line: 4, include: false, errors: [], duplicate: "already-recorded" },
      { line: 5, include: false, errors: ["Date is missing"], duplicate: null },
    ];
    expect(selectRows(rows, [3], []).map((r) => r.line)).toEqual([2]);
    expect(selectRows(rows, [], [4, 5]).map((r) => r.line)).toEqual([2, 3, 4]);
    expect(parseCsv(base.csv).rows).toHaveLength(1);
  });
});
