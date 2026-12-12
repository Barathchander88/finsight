import { describe, expect, it } from "vitest";
import { demoWorkspace } from "@/lib/dev/demo-data";
import type { IsoDate } from "@/lib/finance/dates";
import {
  affordFormSchema,
  affordQueryFromParams,
  checkAffordability,
  EMPTY_AFFORD_FORM,
  recentMonthlySurplus,
} from "@/lib/intelligence/affordability";
import type { Workspace } from "@/lib/workspace/types";
import { account, blank, budget, cat, contribution, d, goal, rs, salary, spend, steadyHistory, TODAY } from "./intelligence-fixtures";

/** ₹10,000 cash, ₹20,000 pay on the 1st, no history: no everyday spending, no buffer. */
function simple(): Workspace {
  return { ...blank(), accounts: [account("acc-1", 10_000)], incomeSources: [salary(20_000, "2027-01-01")] };
}

const ask = (w: Workspace, rupees: number, date: string = TODAY, extra: { label?: string; categoryId?: string | null } = {}) =>
  checkAffordability(w, {
    amountMinor: rs(rupees),
    date: date as IsoDate,
    label: extra.label ?? "phone",
    categoryId: extra.categoryId ?? null,
  });

describe("can I afford it?", () => {
  it("says yes when the lowest point stays above the buffer", () => {
    const r = ask(simple(), 8_000);
    expect(r.verdict).toBe("yes");
    expect(r.headline).toBe("Yes, phone fits");
    expect(r.buffer.minor).toBe(0);
    expect(r.before).toEqual({ minor: rs(10_000), date: TODAY });
    expect(r.after).toEqual({ minor: rs(2_000), date: TODAY });
    expect(r.headroomAfterMinor).toBe(rs(2_000));
    expect(r.saferDate).toBeNull();
    expect(r.actions[0]).toBe("Buying today leaves ₹2,000 above your safety buffer at the lowest point (11 Dec).");
    expect(r.windowEnd).toBe("2027-01-10");
    expect(r.events.map((e) => e.kind)).toEqual(["one-off", "income"]);
  });

  it("says wait until the next pay day when buying after it fits", () => {
    const r = ask(simple(), 15_000);
    expect(r.verdict).toBe("wait");
    expect(r.saferDate).toBe("2027-01-01");
    expect(r.saferReason).toBe("after Employer pay");
    expect(r.headline).toBe("Wait until 1 Jan");
    expect(r.maxOnDateMinor).toBe(rs(10_000));
    expect(r.actions).toEqual([
      "Buying today would take your balance to −₹5,000 on 11 Dec, ₹5,000 short of your buffer.",
      "Pay on 1 Jan, after Employer pay.",
      "Up to ₹10,000 fits today without touching your buffer.",
    ]);
    // A later chosen date is checked from that date on.
    const later = ask(simple(), 15_000, "2026-12-20");
    expect(later.verdict).toBe("wait");
    expect(later.after.date).toBe("2026-12-20");
    expect(later.actions[0]).toContain("on 20 Dec");
  });

  it("says not now when no pay day in 60 days makes room, with a savings plan", () => {
    const r = ask(simple(), 100_000);
    expect(r.verdict).toBe("no");
    expect(r.headline).toBe("Not now");
    expect(r.saferDate).toBeNull();
    // Shortfall ₹90,000 with no history to plan from → 12 equal months.
    expect(r.actions.at(-1)).toBe("Save ₹7,500 a month for 12 months. There is no complete month of records yet to plan from.");
    expect(r.slip.lines.at(-1)).toMatchObject({ op: "=", label: "Below the buffer by", minor: rs(-90_000) });
  });

  it("plans from the recent monthly surplus, and admits when it would take years", () => {
    const w = { ...simple(), accounts: [account("acc-1", 10_000, { openingBalanceDate: d("2026-11-30") })], transactions: steadyHistory() };
    expect(recentMonthlySurplus(w)).toBe(rs(20_000));
    const r = ask(w, 60_000);
    expect(r.verdict).toBe("no");
    const shortfall = r.buffer.minor - r.after.minor;
    const months = Math.ceil(shortfall / rs(20_000));
    expect(r.actions.at(-1)).toMatch(new RegExp(`^Save ₹[\\d,.]+ a month for ${months} months, then check again\\.$`));
    const never = ask(w, 10_000_000);
    expect(never.verdict).toBe("no");
    expect(never.actions.at(-1)).toBe("At your recent saving of ₹20,000 a month, this would take more than 3 years to cover.");
  });

  it("asks people who only overspend to spend less", () => {
    const w = {
      ...simple(),
      accounts: [account("acc-1", 1_000, { openingBalanceDate: d("2026-11-30") })],
      transactions: [spend("2026-11-05", 5_000)],
    };
    const r = ask(w, 50_000);
    expect(r.verdict).toBe("no");
    expect(r.actions.at(-1)).toContain("Your recent months left nothing over, so this means spending less.");
  });

  it("is the forecast with a one-off: the purchase lowers the low point by exactly its amount", () => {
    const w = { ...simple(), accounts: [account("acc-1", 60_000, { openingBalanceDate: d("2026-11-30") })], transactions: steadyHistory() };
    const r = ask(w, 7_500, "2026-12-18");
    expect(r.after.minor).toBe(r.before.minor - rs(7_500));
    expect(r.after.date).toBe(r.before.date);
    expect(r.headroomBeforeMinor).toBe(r.before.minor - r.buffer.minor);
    // A usual month is ₹30,000, capped at half the ₹60,000 cash.
    expect(r.buffer.minor).toBe(rs(30_000));
  });

  it("sets this month's goal top-ups aside first", () => {
    const base = ask(simple(), 1_000);
    const withGoal = ask(
      { ...simple(), goals: [goal("Bike", 3_000, 0, "2027-02-28")], contributions: [contribution("Other", 1, "2026-12-01")] },
      1_000,
    );
    expect(withGoal.goalsMinor).toBe(rs(1_000));
    expect(withGoal.before.minor).toBe(base.before.minor - rs(1_000));
    expect(withGoal.slip.basis.join(" ")).toContain("Goal top-ups still due this month (₹1,000)");
  });

  it("shows what a categorised purchase does to its budgets, without changing the verdict", () => {
    const w = {
      ...simple(),
      transactions: [spend("2026-12-05", 3_000, cat("food", "groceries"))],
      budgets: [budget("Food", cat("food"), 5_000), budget("Fun", cat("lifestyle"), 1_000), budget("All", null, 50_000)],
    };
    const r = ask(w, 4_000, TODAY, { categoryId: cat("food", "restaurant") });
    expect(r.categoryName).toBe("Restaurant");
    expect(r.budgets.map((b) => [b.name, b.afterMinor, b.over, b.utilisationBp])).toEqual([
      ["Food", rs(7_000), true, 14_000],
      ["All", rs(7_000), false, 1_400],
    ]);
    expect(r.verdict).toBe(ask(w, 4_000).verdict);
    expect(ask(w, 4_000).budgets).toEqual([]);
  });

  it("works on the demo workspace", () => {
    const w = demoWorkspace(TODAY);
    expect(ask(w, 5_000).verdict).toBe("yes");
    const wait = ask(w, 25_000);
    expect(wait.verdict).toBe("wait");
    expect(wait.saferDate).toBe("2027-02-01");
    expect(wait.maxOnDateMinor).toBe(rs(16_926.65));
    expect(ask(w, 45_000).verdict).toBe("no");
    expect(ask(w, 45_000).actions.at(-1)).toBe("Save ₹9,357.79 a month for 3 months, then check again.");
  });
});

describe("the affordability form", () => {
  const schema = affordFormSchema(TODAY);

  it("checks the amount, date and label the same way in the browser and on the server", () => {
    expect(schema.parse({ amount: "45,000", date: "", label: " Laptop ", category: "" })).toEqual({
      amount: rs(45_000),
      date: TODAY,
      label: "Laptop",
      category: "",
    });
    const issue = (v: Partial<typeof EMPTY_AFFORD_FORM>) =>
      schema.safeParse({ ...EMPTY_AFFORD_FORM, amount: "100", ...v }).error?.issues[0]?.message;
    expect(issue({ amount: "" })).toBe("Enter the amount");
    expect(issue({ amount: "abc" })).toBe("Use digits only, like 25000 or 1,250.50");
    expect(issue({ amount: "0" })).toBe("Amount must be more than zero");
    expect(issue({ amount: "1000000001" })).toBe("Enter an amount up to ₹100 crore");
    expect(issue({ date: "11/12/2026" })).toBe("Choose a date");
    expect(issue({ date: "2026-12-10" })).toBe("Choose today or a later date");
    expect(issue({ date: "2027-02-10" })).toBe("Choose a date by 9 Feb 2027 (within 60 days)");
    expect(issue({ label: "x".repeat(61) })).toBe("Keep it under 60 characters");
  });

  it("reads the question from the address and validates it again", () => {
    const w = demoWorkspace(TODAY);
    expect(affordQueryFromParams({}, w)).toEqual({ values: EMPTY_AFFORD_FORM, input: null, errors: {} });
    const bad = affordQueryFromParams({ amount: "lots", date: "2020-01-01" }, w);
    expect(bad.input).toBeNull();
    expect(bad.errors).toEqual({ amount: "Use digits only, like 25000 or 1,250.50", date: "Choose today or a later date" });
    expect(affordQueryFromParams({ amount: "500", category: "cat-nope" }, w).errors).toEqual({
      category: "Choose a category from the list",
    });
    const ok = affordQueryFromParams(
      { amount: ["2,500", "9"], date: "2026-12-20", label: "Shoes", category: cat("lifestyle", "shopping") },
      w,
    );
    expect(ok.input).toEqual({ amountMinor: rs(2_500), date: "2026-12-20", label: "Shoes", categoryId: cat("lifestyle", "shopping") });
  });
});
