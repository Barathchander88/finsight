import { describe, expect, it } from "vitest";
import { demoWorkspace } from "@/lib/dev/demo-data";
import { monthlyReview, reviewMonthFromParams, reviewMonthOptions } from "@/lib/intelligence/monthly-review";
import type { Workspace } from "@/lib/workspace/types";
import { account, blank, budget, cat, contribution, d, earn, goal, occurrence, rule, salary, spend, TODAY } from "./intelligence-fixtures";

const texts = (bullets: Array<{ text: string }>) => bullets.map((b) => b.text);

function twoMonths(extra: Partial<Workspace> = {}): Workspace {
  return {
    ...blank(),
    accounts: [account("acc-1", 10_000)],
    transactions: [
      earn("2026-10-01", 40_000),
      spend("2026-10-05", 2_000, cat("food", "groceries")),
      spend("2026-10-06", 2_000, cat("transport", "cab")),
      spend("2026-10-07", 1_000, cat("lifestyle", "shopping")),
      spend("2026-10-08", 3_000, cat("personal", "fitness")),
      earn("2026-11-01", 44_000),
      spend("2026-11-05", 2_600, cat("food", "groceries")), // +30%, +₹600: a rise worth a line
      spend("2026-11-06", 2_300, cat("transport", "cab")), // +15%: below the 20% bar
      spend("2026-11-07", 1_450, cat("lifestyle", "shopping")), // +45% but only ₹450: below the ₹500 bar
      spend("2026-11-08", 1_000, cat("personal", "fitness")), // −₹2,000: a fall worth a line
    ],
    ...extra,
  };
}

describe("monthly review", () => {
  it("lists wins, things to watch and next steps, each with figures and a slip", () => {
    const r = monthlyReview(twoMonths(), d("2026-11-01"));
    expect(r.label).toBe("November 2026");
    expect(r.previousLabel).toBe("October 2026");
    expect(r.totals.incomeMinor).toBe(4_400_000);
    expect(r.totals.expensesMinor).toBe(735_000);
    expect(texts(r.wins)).toEqual([
      "You kept ₹36,650 of ₹44,000 (83.3%).",
      "You kept ₹4,650 more than in Oct.",
      "Income rose ₹4,000 (+10.0%) on Oct.",
      "Spent ₹2,000 less on Personal than in Oct (−66.7%).",
    ]);
    expect(texts(r.watch)).toEqual(["Food rose ₹600 on Oct (+30.0%)."]);
    expect(texts(r.next)).toEqual(["Bring Food back to about ₹2,000, its Oct level."]);
    for (const b of [...r.wins, ...r.watch, ...r.next]) {
      expect(b.slip.lines.length).toBeGreaterThan(0);
      expect(b.slip.basis).toContain("Computed from your records by fixed rules.");
    }
    expect(r.wins[0]?.slip.lines.map((l) => l.minor ?? l.text)).toEqual([4_400_000, 735_000, 3_665_000, "83.3%"]);
  });

  it("flags spending more than came in, and a fall in income", () => {
    const w = twoMonths();
    const lean = { ...w, transactions: [...w.transactions.filter((t) => t.date !== "2026-11-01"), earn("2026-11-01", 5_000)] };
    const r = monthlyReview(lean, d("2026-11-01"));
    expect(texts(r.watch)).toContain("₹2,350 more went out than came in.");
    expect(texts(r.watch)).toContain("Income fell ₹35,000 (−87.5%) on Oct.");
    expect(texts(r.watch)).toContain("You kept ₹34,350 less than in Oct.");
    expect(texts(r.next)).toContain("Keep spending under ₹5,000: about ₹2,350 less than in Nov.");
  });

  it("reports budgets kept and broken", () => {
    const r = monthlyReview(twoMonths({ budgets: [budget("Food", cat("food"), 2_500), budget("All", null, 20_000)] }), d("2026-11-01"));
    expect(texts(r.wins)).toContain("Kept 1 of 2 budgets.");
    expect(texts(r.watch)).toContain("Food went over: ₹2,600 of ₹2,500 (104%).");
    expect(texts(r.next)).toContain("Plan Food at ₹2,500, or raise the limit to ₹2,600 if that is the real cost.");
    const all = monthlyReview(twoMonths({ budgets: [budget("All", null, 20_000)] }), d("2026-11-01"));
    expect(texts(all.wins)).toContain("Kept all 1 budget.");
  });

  it("reports goal money in and out, and bills that cost more than usual", () => {
    const w = twoMonths();
    const bill = spend("2026-11-20", 1_150, cat("housing", "utilities"));
    const small = spend("2026-11-21", 1_050, cat("housing", "utilities"));
    const r = monthlyReview(
      {
        ...w,
        transactions: [...w.transactions, bill, small],
        rules: [rule("r-power", "Electricity", 1_000, "2026-12-20"), rule("r-net", "Internet", 1_000, "2026-12-21")],
        occurrences: [occurrence("r-power", "2026-11-20", 1_000, bill.id), occurrence("r-net", "2026-11-21", 1_000, small.id)],
        goals: [goal("Bike", 30_000, 5_000, "2027-06-30")],
        contributions: [
          contribution("Bike", 3_000, "2026-11-03"),
          contribution("Bike", -500, "2026-11-25"),
          contribution("Bike", 1_000, "2026-10-03"),
        ],
      },
      d("2026-11-01"),
    );
    expect(texts(r.wins)).toContain("Put ₹3,000 into goals: Bike ₹3,000.");
    expect(texts(r.watch)).toContain("Took ₹500 out of Bike.");
    // ₹150 and 15% over: flagged. ₹50 and 5% over: not.
    expect(texts(r.watch)).toContain("Electricity came to ₹1,150, ₹150 (15%) more than the usual ₹1,000.");
    expect(texts(r.watch).some((t) => t.startsWith("Internet"))).toBe(false);
  });

  it("adds what is still due and the goal top-ups only for the month just gone", () => {
    const w = twoMonths({
      incomeSources: [salary(44_000, "2027-01-01")],
      rules: [rule("r-power", "Electricity", 1_000, "2026-12-20")],
      goals: [goal("Bike", 30_000, 6_000, "2027-05-31")],
    });
    const last = monthlyReview(w, d("2026-11-01"));
    expect(texts(last.next)).toContain("1 bill still due in Dec: ₹1,000.");
    expect(texts(last.next)).toContain("Put ₹4,000 into goals this month to stay on pace: Bike ₹4,000.");
    const older = monthlyReview(w, d("2026-10-01"));
    expect(older.nextLabel).toBe("November 2026");
    expect(texts(older.next).some((t) => t.includes("still due"))).toBe(false);
  });

  it("says plainly when there is not enough data", () => {
    const empty = monthlyReview(blank(), d("2026-11-01"));
    expect(empty.hasData).toBe(false);
    expect(empty.notes).toEqual([
      "No income or spending is recorded for November 2026. Add transactions or import a statement to review it.",
    ]);
    expect([...empty.wins, ...empty.watch, ...empty.next]).toEqual([]);
    const first = monthlyReview(twoMonths(), d("2026-10-01"));
    expect(first.previousHasData).toBe(false);
    expect(first.previous).toBeNull();
    expect(first.notes).toEqual(["Nothing is recorded for September 2026, so there is no month-on-month comparison."]);
    expect(texts(first.wins)).toEqual(["You kept ₹32,000 of ₹40,000 (80.0%)."]);
  });

  it("matches the demo workspace for November", () => {
    const r = monthlyReview(demoWorkspace(TODAY), d("2026-11-01"));
    expect(texts(r.wins)).toEqual([
      "You kept ₹12,400 of ₹28,000 (44.3%).",
      "You kept ₹4,406 more than in Oct.",
      "Spent ₹1,500 less on Personal than in Oct (−100.0%).",
      "Kept all 5 budgets.",
      "Put ₹5,000 into goals: Emergency fund ₹5,000.",
    ]);
    expect(texts(r.watch)).toEqual([
      "Took ₹2,000 out of New laptop.",
      "Electricity & internet came to ₹1,100, ₹100 (10%) more than the usual ₹1,000.",
    ]);
    expect(texts(r.next)).toEqual([
      "2 bills still due in Dec: ₹1,199.",
      "Put ₹8,025.65 into goals this month to stay on pace: Emergency fund ₹2,692.31, New laptop ₹5,333.34.",
    ]);
  });

  it("offers the last twelve complete months and reads ?month= safely", () => {
    const w = demoWorkspace(TODAY);
    const options = reviewMonthOptions(w);
    expect(options).toHaveLength(12);
    expect(options[0]).toEqual({ value: "2026-11", label: "November 2026" });
    expect(options[11]).toEqual({ value: "2025-12", label: "December 2025" });
    expect(reviewMonthFromParams({}, w)).toBe("2026-11-01");
    expect(reviewMonthFromParams({ month: "2026-03" }, w)).toBe("2026-03-01");
    expect(reviewMonthFromParams({ month: ["2026-02", "x"] }, w)).toBe("2026-02-01");
    expect(reviewMonthFromParams({ month: "2026-12" }, w)).toBe("2026-11-01");
    expect(reviewMonthFromParams({ month: "2024-01" }, w)).toBe("2026-11-01");
    expect(reviewMonthFromParams({ month: "2026-13" }, w)).toBe("2026-11-01");
  });
});
