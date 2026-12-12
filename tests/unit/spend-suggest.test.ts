/**
 * Quick spend screen suggestions: payee → category, recent payees, repeat
 * last, and the "Paid from" order. Pure functions, no network.
 */
import { describe, expect, it } from "vitest";
import type { Transaction } from "@/lib/data/rows";
import type { IsoDate } from "@/lib/finance/dates";
import { orderAccounts, payeeKey, recentPayees, repeatLast, suggestCategory } from "@/lib/spend/suggest";

const today = "2026-12-11" as IsoDate;
let seq = 0;

function tx(p: Partial<Transaction>): Transaction {
  seq += 1;
  return {
    id: `t${seq}`,
    accountId: "acc-hdfc",
    categoryId: null,
    type: "expense",
    status: "cleared",
    amountMinor: 10000,
    accountDeltaMinor: -10000,
    date: today,
    deleted: false,
    title: "Something",
    paymentMethod: "upi",
    transferGroupId: null,
    externalReference: null,
    notes: null,
    tags: [],
    source: "manual",
    importBatchId: null,
    incomeSourceId: null,
    liabilityId: null,
    createdAt: `2026-12-11T00:00:${String(seq % 60).padStart(2, "0")}Z`,
    ...p,
  } as Transaction;
}

const categories = [
  { id: "c-food", name: "Ordering food", type: "expense" as const, isArchived: false },
  { id: "c-groc", name: "Groceries", type: "expense" as const, isArchived: false },
  { id: "c-rest", name: "Restaurant", type: "expense" as const, isArchived: false },
  { id: "c-cab", name: "Cab", type: "expense" as const, isArchived: false },
  { id: "c-old", name: "Shopping", type: "expense" as const, isArchived: true },
  { id: "c-sal", name: "Salary", type: "income" as const, isArchived: false },
];

describe("payeeKey", () => {
  it("drops digits, punctuation and case", () => {
    expect(payeeKey("UPI/Swiggy/4123")).toBe("upi swiggy");
    expect(payeeKey("  Big   Bazaar!! ")).toBe("big bazaar");
    expect(payeeKey("12345")).toBe("");
  });
});

describe("suggestCategory", () => {
  it("uses the category most often given to this payee", () => {
    const history = [
      tx({ title: "Swiggy", categoryId: "c-rest", date: "2026-12-01" as IsoDate }),
      tx({ title: "swiggy ", categoryId: "c-groc", date: "2026-12-02" as IsoDate }),
      tx({ title: "SWIGGY", categoryId: "c-groc", date: "2026-11-02" as IsoDate }),
    ];
    expect(suggestCategory("Swiggy", "expense", history, categories)).toBe("c-groc");
  });

  it("breaks a tie with the most recent use", () => {
    const history = [
      tx({ title: "Corner shop", categoryId: "c-groc", date: "2026-11-01" as IsoDate }),
      tx({ title: "Corner shop", categoryId: "c-rest", date: "2026-12-05" as IsoDate }),
    ];
    expect(suggestCategory("corner shop", "expense", history, categories)).toBe("c-rest");
  });

  it("ignores deleted rows, other directions, archived and missing categories", () => {
    const history = [
      tx({ title: "Uber", categoryId: "c-groc", deleted: true }),
      tx({ title: "Uber", categoryId: "c-sal", type: "income" }),
      tx({ title: "Uber", categoryId: "c-old" }),
      tx({ title: "Uber", categoryId: null }),
      tx({ title: "Uber", categoryId: "c-gone" }),
    ];
    // Falls through to the keyword map: uber → Cab.
    expect(suggestCategory("Uber", "expense", history, categories)).toBe("c-cab");
  });

  it("falls back to keywords, whole words or long substrings", () => {
    expect(suggestCategory("Zomato order", "expense", [], categories)).toBe("c-food");
    expect(suggestCategory("bigbasketnow", "expense", [], categories)).toBe("c-groc");
    expect(suggestCategory("Acme payroll", "income", [], categories)).toBe("c-sal");
  });

  it("skips keyword categories the user does not have, or has archived", () => {
    expect(suggestCategory("Netflix", "expense", [], categories)).toBeNull();
    expect(suggestCategory("Amazon", "expense", [], categories)).toBeNull();
  });

  it("does not match short words inside other words", () => {
    // "ola" must not match "Coca-Cola".
    expect(suggestCategory("Coca Cola", "expense", [], categories)).toBeNull();
  });

  it("returns null for an empty or numeric payee", () => {
    expect(suggestCategory("", "expense", [], categories)).toBeNull();
    expect(suggestCategory("  4321 ", "expense", [], categories)).toBeNull();
  });
});

describe("recentPayees", () => {
  const history = [
    tx({ title: "Swiggy", amountMinor: 25000, date: "2026-12-10" as IsoDate, categoryId: "c-food", paymentMethod: "card" }),
    tx({ title: "swiggy", amountMinor: 18000, date: "2026-12-01" as IsoDate }),
    tx({ title: "Swiggy", amountMinor: 30000, date: "2026-11-20" as IsoDate }),
    tx({ title: "Uber", amountMinor: 9000, date: "2026-12-09" as IsoDate }),
    tx({ title: "Rapido", amountMinor: 5000, date: "2026-12-08" as IsoDate }),
    tx({ title: "Old shop", date: "2026-01-01" as IsoDate }),
    tx({ title: "Tomorrow", date: "2026-12-12" as IsoDate }),
    tx({ title: "Salary", type: "income", date: "2026-12-01" as IsoDate }),
    tx({ title: "   ", date: "2026-12-10" as IsoDate }),
    tx({ title: "999", date: "2026-12-10" as IsoDate }),
  ];

  it("counts uses per payee and keeps the latest details", () => {
    const list = recentPayees(history, "expense", today);
    expect(list.map((p) => p.title)).toEqual(["Swiggy", "Uber", "Rapido"]);
    expect(list[0]).toMatchObject({ uses: 3, lastAmountMinor: 25000, categoryId: "c-food", paymentMethod: "card" });
    expect(list[0]).not.toHaveProperty("last");
  });

  it("respects direction, window and limit", () => {
    expect(recentPayees(history, "income", today).map((p) => p.title)).toEqual(["Salary"]);
    expect(recentPayees(history, "expense", today, { days: 400 }).map((p) => p.title)).toContain("Old shop");
    expect(recentPayees(history, "expense", today, { limit: 1 })).toHaveLength(1);
  });
});

describe("repeatLast", () => {
  it("lists distinct payee + amount pairs, newest first, without imports", () => {
    const history = [
      tx({ title: "Tea", amountMinor: 2000, date: "2026-12-11" as IsoDate, createdAt: "2026-12-11T09:00:00Z" }),
      tx({ title: "tea", amountMinor: 2000, date: "2026-12-10" as IsoDate }),
      tx({ title: "Tea", amountMinor: 3000, date: "2026-12-09" as IsoDate }),
      tx({ title: "Lunch", amountMinor: 15000, date: "2026-12-11" as IsoDate, createdAt: "2026-12-11T13:00:00Z" }),
      tx({ title: "Imported", source: "import", date: "2026-12-11" as IsoDate }),
      tx({ title: "Future", date: "2026-12-20" as IsoDate }),
      tx({ title: "Salary", type: "income", amountMinor: 5000000, date: "2026-12-01" as IsoDate }),
      tx({ title: "Transfer", type: "transfer" as Transaction["type"], date: "2026-12-11" as IsoDate }),
    ];
    const list = repeatLast(history, today);
    expect(list.map((r) => `${r.title}:${r.amountMinor}`)).toEqual(["Lunch:15000", "Tea:2000", "Tea:3000", "Salary:5000000"]);
    expect(list[3]!.direction).toBe("income");
  });

  it("stops at the limit", () => {
    const history = Array.from({ length: 9 }, (_, i) => tx({ title: `Shop ${"abcdefghi"[i]}`, amountMinor: 100 * (i + 1) }));
    expect(repeatLast(history, today)).toHaveLength(5);
    expect(repeatLast(history, today, 2)).toHaveLength(2);
  });
});

describe("orderAccounts", () => {
  const accounts = [{ id: "a" }, { id: "b" }, { id: "c" }];
  const history = [
    tx({ accountId: "b", date: "2026-12-10" as IsoDate }),
    tx({ accountId: "c", date: "2026-12-01" as IsoDate }),
    tx({ accountId: "c", date: "2026-11-01" as IsoDate }),
    tx({ accountId: "a", date: "2026-12-11" as IsoDate, deleted: true }),
  ];

  it("puts the last-used account first, then by latest activity", () => {
    expect(orderAccounts(accounts, history, "c").map((a) => a.id)).toEqual(["c", "b", "a"]);
    expect(orderAccounts(accounts, history, null).map((a) => a.id)).toEqual(["b", "c", "a"]);
    expect(orderAccounts(accounts, history, "a").map((a) => a.id)).toEqual(["a", "b", "c"]);
  });

  it("does not change the input", () => {
    orderAccounts(accounts, history, "c");
    expect(accounts.map((a) => a.id)).toEqual(["a", "b", "c"]);
  });
});
