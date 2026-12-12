import { describe, expect, it } from "vitest";
import { demoWorkspace } from "@/lib/dev/demo-data";
import {
  bandFor,
  HEALTH_WEIGHTS,
  type HealthFactorId,
  linearPoints,
  moneyHealth,
  NOT_ENOUGH_HISTORY,
} from "@/lib/intelligence/health-score";
import type { Workspace } from "@/lib/workspace/types";
import { account, blank, budget, cat, d, earn, liability, rs, rule, salary, spend, steadyHistory, TODAY } from "./intelligence-fixtures";

function steady(): Workspace {
  return {
    ...blank(),
    accounts: [account("acc-1", 10_000)],
    transactions: steadyHistory(),
    incomeSources: [salary(50_000, "2027-01-01")],
    rules: [rule("r-net", "Internet", 1_000, "2026-12-20")],
  };
}

const factor = (w: Workspace, id: HealthFactorId) => moneyHealth(w).factors.find((f) => f.id === id)!;

describe("points and bands", () => {
  it("scores in a straight line between the two ends, in either direction", () => {
    expect(linearPoints(25, 2_000, 0, 2_000)).toBe(25);
    expect(linearPoints(25, 9_000, 0, 2_000)).toBe(25);
    expect(linearPoints(25, 1_000, 0, 2_000)).toBe(13);
    expect(linearPoints(25, -500, 0, 2_000)).toBe(0);
    expect(linearPoints(15, 1_000, 4_000, 1_000)).toBe(15);
    expect(linearPoints(15, 2_500, 4_000, 1_000)).toBe(8);
    expect(linearPoints(15, 5_000, 4_000, 1_000)).toBe(0);
    expect(linearPoints(10, 5, 5, 5)).toBe(10);
    expect(linearPoints(10, 4, 5, 5)).toBe(0);
  });

  it("puts band edges where the design says: 80 / 60 / 40", () => {
    expect([100, 80, 79, 60, 59, 40, 39, 0].map(bandFor)).toEqual([
      "strong",
      "strong",
      "steady",
      "steady",
      "stretched",
      "stretched",
      "at-risk",
      "at-risk",
    ]);
  });

  it("weights add up to 100", () => {
    expect(Object.values(HEALTH_WEIGHTS).reduce((a, b) => a + b, 0)).toBe(100);
  });
});

describe("money health", () => {
  it("refuses to score a new workspace instead of guessing", () => {
    const h = moneyHealth(blank());
    expect(h.score).toBeNull();
    expect(h.band).toBeNull();
    expect(h.possible).toBe(15); // only "no debts owing" is known
    expect(h.reason).toContain("A score needs at least 40");
    const thin = h.factors.filter((f) => f.points === null);
    expect(thin.map((f) => f.id)).toEqual(["savings-rate", "emergency-cover", "budgets", "bills-covered", "spending-trend"]);
    for (const f of thin) {
      expect(f.figure).toBe(NOT_ENOUGH_HISTORY);
      expect(f.slip.lines[0]?.text).toContain("excluded");
    }
  });

  it("leaves thin factors out of the denominator", () => {
    const h = moneyHealth(steady());
    const points = Object.fromEntries(h.factors.map((f) => [f.id, f.points]));
    // Savings 40% → 25; cover ₹1,30,000 ÷ ₹30,000 = 4.33 months → round(25 × 43,333 ÷ 60,000) = 18;
    // no debts → 15; no budgets → left out; bills 130× → 10; spending flat → 10.
    expect(points).toEqual({
      "savings-rate": 25,
      "emergency-cover": 18,
      "debt-load": 15,
      budgets: null,
      "bills-covered": 10,
      "spending-trend": 10,
    });
    expect(h.earned).toBe(78);
    expect(h.possible).toBe(85);
    expect(h.score).toBe(92); // round(78 ÷ 85 × 100)
    expect(h.band).toBe("strong");
    expect(h.slip.lines.at(-1)).toMatchObject({ op: "×", text: "92" });
    expect(h.slip.basis.join(" ")).toContain("Left out for now: Budgets kept.");
    // The factor with the most points to gain comes first; unscored ones last.
    expect(h.top.map((f) => f.id)).toEqual(["emergency-cover", "savings-rate", "debt-load"]);
  });

  it("savings rate: thin with one month, none without income, zero when spending exceeds income", () => {
    const one = { ...steady(), transactions: [earn("2026-11-01", 50_000), spend("2026-11-10", 10_000)] };
    expect(factor(one, "savings-rate").points).toBeNull();
    expect(factor(one, "savings-rate").why).toContain("one so far");
    const noIncome = { ...steady(), transactions: [spend("2026-10-10", 5_000), spend("2026-11-10", 5_000)] };
    expect(factor(noIncome, "savings-rate").why).toContain("No income is recorded");
    const over = {
      ...steady(),
      transactions: [earn("2026-10-01", 10_000), spend("2026-10-10", 12_000), earn("2026-11-01", 10_000), spend("2026-11-10", 12_000)],
    };
    const f = factor(over, "savings-rate");
    expect(f.points).toBe(0);
    expect(f.why).toContain("More went out than came in");
    // 10% kept → half points, and the action names the monthly gap to 20%.
    const tenPct = {
      ...steady(),
      transactions: [earn("2026-10-01", 10_000), spend("2026-10-10", 9_000), earn("2026-11-01", 10_000), spend("2026-11-10", 9_000)],
    };
    const g = factor(tenPct, "savings-rate");
    expect(g.points).toBe(13);
    expect(g.action).toBe("Keep about ₹1,000 more each month to reach 20%.");
  });

  it("emergency cover: needs two months of spending and an account", () => {
    expect(factor({ ...steady(), accounts: [] }, "emergency-cover").why).toContain("No bank or cash account");
    const one = { ...steady(), transactions: [spend("2026-11-10", 1_000)] };
    expect(factor(one, "emergency-cover").points).toBeNull();
    const full = factor({ ...steady(), accounts: [account("acc-1", 100_000)] }, "emergency-cover");
    expect(full.points).toBe(25);
    expect(full.action).toContain("Covered");
  });

  it("debt load: scores EMIs against income, and never guesses a missing payment", () => {
    const emi = { ...steady(), liabilities: [liability("Car loan", 100_000, { monthlyPaymentMinor: rs(10_000), interestRateBp: 1_100 })] };
    const f = factor(emi, "debt-load");
    // ₹10,000 ÷ ₹50,000 = 20% → round(15 × 2,000 ÷ 3,000) = 10.
    expect(f.points).toBe(10);
    expect(f.figure).toBe("20.0% of monthly income goes to debt payments");
    expect(f.action).toContain("Pay extra on Car loan first");
    const missing = { ...steady(), liabilities: [liability("Friend", 5_000)] };
    expect(factor(missing, "debt-load").points).toBeNull();
    expect(factor(missing, "debt-load").why).toContain("Friend");
    const noIncome = { ...emi, transactions: [] };
    expect(factor(noIncome, "debt-load").points).toBeNull();
    const light = { ...steady(), liabilities: [liability("Card", 5_000, { minimumDueMinor: rs(500) })] };
    expect(factor(light, "debt-load").points).toBe(15);
    expect(factor(light, "debt-load").action).toContain("₹4,500");
  });

  it("budgets: an equal share for each budget kept last month", () => {
    const w = { ...steady(), budgets: [budget("Food", cat("food"), 25_000), budget("Everything", null, 40_000)] };
    const f = factor(w, "budgets");
    expect(f.points).toBe(8); // 1 of 2 kept → 7.5 → 8
    expect(f.figure).toBe("1 of 2 budgets kept in Nov");
    expect(f.action).toContain("Food went over by ₹5,000");
    const later = { ...steady(), budgets: [budget("New", null, 1_000, { startDate: d("2026-12-01") })] };
    expect(factor(later, "budgets").why).toContain("No budget was running");
    const quiet = { ...steady(), transactions: [], budgets: [budget("Food", cat("food"), 1_000)] };
    expect(factor(quiet, "budgets").why).toContain("No records in Nov");
  });

  it("bills covered: full at twice the next 30 days' bills, thin with no commitments", () => {
    expect(factor({ ...steady(), rules: [] }, "bills-covered").points).toBeNull();
    const tight = {
      ...steady(),
      accounts: [account("acc-1", 15_000, { openingBalanceDate: d("2026-11-30") })],
      rules: [rule("r", "Rent", 10_000, "2026-12-15")],
    };
    const f = factor(tight, "bills-covered");
    // ₹15,000 ÷ ₹10,000 = 1.5× → round(10 × 15,000 ÷ 20,000) = 8.
    expect(f.points).toBe(8);
    expect(f.action).toBe("Keep ₹5,000 more in your bank before the bills fall due.");
    const later = { ...steady(), rules: [rule("r", "Insurance", 9_000, "2027-03-01")] };
    expect(factor(later, "bills-covered").points).toBe(10);
    expect(factor({ ...steady(), accounts: [] }, "bills-covered").points).toBeNull();
  });

  it("spending trend: none at 30% above the earlier average, and names the riser", () => {
    const base = steadyHistory().filter((t) => !t.date.startsWith("2026-11"));
    const up = {
      ...steady(),
      transactions: [
        ...base,
        earn("2026-11-01", 50_000),
        spend("2026-11-10", 30_000),
        spend("2026-11-20", 9_000, cat("lifestyle", "shopping")),
      ],
    };
    const f = factor(up, "spending-trend");
    expect(f.points).toBe(0); // +30%
    expect(f.action).toContain("Lifestyle rose the most (+₹9,000)");
    const thin = { ...steady(), transactions: [spend("2026-10-10", 1_000), spend("2026-11-10", 1_000)] };
    expect(factor(thin, "spending-trend").points).toBeNull();
    const none = { ...steady(), transactions: base };
    expect(factor(none, "spending-trend").why).toContain("No spending is recorded in Nov");
  });

  it("scores the demo workspace 86, Strong", () => {
    const h = moneyHealth(demoWorkspace(TODAY));
    expect(h.score).toBe(86);
    expect(h.band).toBe("strong");
    expect(h.factors.map((f) => f.points)).toEqual([25, 11, 15, 15, 10, 10]);
    expect(h.factors[1]?.figure).toBe("2.6 months of usual spending held in cash");
  });
});
