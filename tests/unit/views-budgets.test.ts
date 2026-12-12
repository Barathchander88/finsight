/** Budgets view model on the sample data, 11 Dec 2026. */
import { describe, expect, it } from "vitest";
import { demoCategoryId as cat, demoWorkspace } from "@/lib/dev/demo-data";
import type { IsoDate } from "@/lib/finance/dates";
import { budgetFormSchema } from "@/lib/validation/budgets";
import { budgetsView, budgetTransactionsQuery } from "@/lib/views/budgets";

const rupees = (n: number) => n * 100;
const today = "2026-12-11" as IsoDate;
const w = demoWorkspace(today);

describe("budgetsView", () => {
  const v = budgetsView(w);
  const byName = Object.fromEntries(v.rows.map((r) => [r.budget.name, r]));

  it("totals category budgets and keeps the all-spending budget apart", () => {
    // Food 5,000 + Getting around 2,000 (+800 carried) + Utilities 1,200 + Lifestyle 3,000
    expect(v.categoryBudgetedMinor).toBe(rupees(12_000));
    expect(v.categorySpentMinor).toBe(rupees(4_000 + 1_500 + 1_000 + 0));
    expect(v.categoryUtilisation).toEqual({ available: true, basisPoints: 5_417 });
    expect(v.overall?.status.spentMinor).toBe(rupees(16_200));
    expect(v.rows.at(-1)!.budget.categoryId).toBeNull();
  });

  it("orders category budgets by how much is used and counts warnings", () => {
    expect(v.rows.slice(0, 2).map((r) => r.budget.name)).toEqual(["Utilities", "Food"]);
    expect(byName.Food!.status.health).toBe("watch");
    expect(byName["Getting around"]!.status.carriedMinor).toBe(rupees(800));
    expect(v.watchCount).toBe(2);
    expect(v.overCount).toBe(0);
  });

  it("shows spending no budget covers, leaving out budgeted sub-categories", () => {
    expect(Object.fromEntries(v.unbudgeted.map((r) => [r.name, r.spentMinor]))).toEqual({ Housing: rupees(6_700), Family: rupees(3_000) });
  });

  it("links each budget to its spending for the current period", () => {
    expect(byName.Food!.transactionsQuery).toBe(`category=${cat("food")}&type=expense&from=2026-12-01&to=2026-12-31`);
    expect(budgetTransactionsQuery({ categoryId: null }, null)).toBe("type=expense");
  });
});

describe("budgetFormSchema", () => {
  const valid = {
    name: "Food",
    categoryId: "none",
    amount: "5,000",
    period: "monthly",
    startDate: "2026-12-01",
    endDate: "",
    rollover: false,
    alertThreshold: "80",
  };

  it("maps a valid form to a database row", () => {
    const parsed = budgetFormSchema.safeParse(valid);
    expect(parsed.success && parsed.data).toEqual({
      name: "Food",
      category_id: null,
      amount_minor: rupees(5_000),
      period_type: "monthly",
      start_date: "2026-12-01",
      end_date: null,
      rollover_enabled: false,
      alert_threshold: 80,
    });
  });

  it("needs an end date for a one-off budget and refuses rollover on one", () => {
    const custom = budgetFormSchema.safeParse({ ...valid, period: "custom", rollover: true });
    expect(custom.success).toBe(false);
    if (custom.success) return;
    expect(custom.error.issues.map((i) => i.path[0]).sort()).toEqual(["endDate", "rollover"]);
  });

  it("refuses an end before the start and a threshold over 100", () => {
    expect(budgetFormSchema.safeParse({ ...valid, endDate: "2026-11-01" }).success).toBe(false);
    expect(budgetFormSchema.safeParse({ ...valid, alertThreshold: "120" }).success).toBe(false);
    expect(budgetFormSchema.safeParse({ ...valid, amount: "0" }).success).toBe(false);
  });
});
