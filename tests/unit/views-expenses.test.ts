/** Expenses module view model, on the PRD §32 sample data (11 Dec 2026). */
import { describe, expect, it } from "vitest";
import { demoCategoryId as cat, demoWorkspace } from "@/lib/dev/demo-data";
import type { IsoDate } from "@/lib/finance/dates";
import { resolvePeriod } from "@/lib/finance/periods";
import { categoryTransactionsHref, categoryTree, expensesModel } from "@/lib/views/expenses";

const today = "2026-12-11" as IsoDate;
const w = demoWorkspace(today);
const december = resolvePeriod("this-month", today);

describe("expensesModel", () => {
  const m = expensesModel(w, december);

  it("matches the Overview's December spending and its categories", () => {
    expect(m.totalMinor).toBe(1_620_000);
    expect(m.rows.slice(0, 4).map((r) => [r.name, r.spentMinor])).toEqual([
      ["Housing", 770_000],
      ["Food", 400_000],
      ["Family", 300_000],
      ["Transportation", 150_000],
    ]);
    expect(m.rows.filter((r) => r.spentMinor > 0).reduce((a, r) => a + r.spentMinor, 0)).toBe(m.totalMinor);
  });

  it("compares with November and averages over the elapsed days", () => {
    expect(m.previous.label).toBe("November 2026");
    expect(m.elapsedDays).toBe(11);
    expect(m.dailyAverageMinor).toBe(Math.round(1_620_000 / 11));
    expect(m.months).toHaveLength(6);
    expect(m.months.at(-1)?.expensesMinor).toBe(1_620_000);
  });

  it("keeps last period's categories in the comparison when nothing was spent now", () => {
    const zero = m.rows.filter((r) => r.spentMinor === 0);
    for (const r of zero) {
      expect(r.previousMinor).toBeGreaterThan(0);
      expect(r.change).toEqual({ available: true, basisPoints: -10_000 });
    }
  });

  it("links each category to its filtered transactions", () => {
    const food = m.rows.find((r) => r.name === "Food")!;
    expect(food.href).toBe(`/transactions?category=${cat("food")}&from=2026-12-01&to=2026-12-31`);
    expect(categoryTransactionsHref("uncategorised", december)).toContain("category=uncategorised");
  });
});

describe("categoryTree", () => {
  it("nests sub-categories and counts their entries", () => {
    const tree = categoryTree(w.categories, w.transactions, "expense");
    const food = tree.find((c) => c.name === "Food")!;
    expect(food.children.map((c) => c.name)).toContain("Groceries");
    expect(food.children.find((c) => c.name === "Groceries")!.entries).toBeGreaterThan(0);
    expect(tree.every((c) => c.type === "expense")).toBe(true);
  });
});
