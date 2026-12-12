import { describe, expect, it } from "vitest";
import { demoWorkspace } from "@/lib/dev/demo-data";
import { debtDues, formatMonths, nextIncome, planSetup, previousMonthStart, safetyBuffer } from "@/lib/intelligence/shared";
import { goalTopUps, safeToSpend } from "@/lib/intelligence/safe-to-spend";
import { overviewDecisions } from "@/lib/intelligence";
import { account, blank, contribution, d, goal, liability, rs, rule, salary, steadyHistory, TODAY } from "./intelligence-fixtures";

/** ₹10,000 opening + six months of +₹50,000/−₹30,000 = ₹1,30,000 cash; ₹30,000 a usual month. */
function steady() {
  const w = blank();
  return {
    ...w,
    accounts: [account("acc-1", 10_000)],
    transactions: steadyHistory(),
    incomeSources: [salary(50_000, "2027-01-01")],
    rules: [
      rule("r-net", "Internet", 1_000, "2026-12-20"),
      rule("r-rent", "Rent", 15_000, "2027-01-05"),
      rule("r-paused", "Gym", 500, "2026-12-15", { status: "paused", isActive: false }),
    ],
    goals: [
      goal("Bike", 30_000, 7_000, "2027-05-31"),
      goal("Old trip", 10_000, 2_000, "2026-10-01"),
      goal("Someday", 5_000, 0, null),
      goal("Paused", 5_000, 0, "2027-06-30", { status: "paused" }),
    ],
    contributions: [contribution("Bike", 1_000, "2026-12-05"), contribution("Bike", 6_000, "2026-11-05")],
  };
}

describe("safe to spend", () => {
  it("is cash − bills before the next pay − this month's goal top-ups − the buffer", () => {
    const s = safeToSpend(steady());
    expect(s.cashMinor).toBe(rs(130_000));
    // Only the internet bill falls before pay on 1 Jan; rent is after it and the gym is paused.
    expect(s.bills).toEqual([{ date: "2026-12-20", label: "Internet", amountMinor: rs(1_000) }]);
    // Bike: (₹23,000 left + ₹1,000 already put in this month) ÷ 6 months = ₹4,000, less the ₹1,000 = ₹3,000.
    expect(s.goals).toEqual([{ goalId: "Bike", name: "Bike", amountMinor: rs(3_000), plannedMinor: rs(4_000), putInMinor: rs(1_000) }]);
    expect(s.buffer.minor).toBe(rs(30_000));
    expect(s.buffer.capped).toBe(false);
    expect(s.amountMinor).toBe(rs(96_000));
    expect(s.over).toBe(false);
    expect(s.untilDate).toBe("2026-12-31");
    expect(s.days).toBe(21);
    expect(s.dailyMinor).toBe(Math.floor(rs(96_000) / 21));
    expect(s.caption).toBe("until salary on 1 Jan");
    expect(s.nextIncome).toEqual({ date: "2027-01-01", label: "Employer", amountMinor: rs(50_000) });
  });

  it("shows every line on the slip, and says what was left out", () => {
    const s = safeToSpend(steady());
    expect(s.slip.lines.map((l) => [l.op, l.minor])).toEqual([
      ["", rs(130_000)],
      ["−", rs(1_000)],
      ["−", rs(3_000)],
      ["−", rs(30_000)],
      ["=", rs(96_000)],
      ["", Math.floor(rs(96_000) / 21)],
    ]);
    const basis = s.slip.basis.join(" ");
    expect(basis).toContain("Computed from your records by fixed rules.");
    expect(basis).toContain("Overdue goals are left out until they have a new date: Old trip.");
    expect(basis).toContain("Goals without a target date have no monthly amount: Someday.");
    expect(basis).toContain("It is not counted until it arrives.");
  });

  it("says 'Over by' instead of showing a bare negative", () => {
    const w = steady();
    const low = {
      ...w,
      accounts: [account("acc-1", 5_000, { openingBalanceDate: d("2026-11-30") })],
      rules: [...w.rules, rule("r-big", "School fees", 4_000, "2026-12-15")],
      goals: [],
    };
    const s = safeToSpend(low);
    // Buffer: a usual month is ₹30,000 but never more than half of the ₹5,000 cash.
    expect(s.buffer).toMatchObject({ minor: rs(2_500), capped: true, capMinor: rs(2_500) });
    expect(s.amountMinor).toBe(rs(5_000 - 5_000 - 2_500));
    expect(s.over).toBe(true);
    expect(s.dailyMinor).toBeNull();
    expect(s.slip.lines.at(-1)).toMatchObject({ op: "=", label: "Over by, until 31 Dec" });
    expect(s.buffer.note).toContain("capped at half your cash");
  });

  it("runs to the month end with no pay scheduled, and holds no buffer without history", () => {
    const w = { ...blank(), accounts: [account("acc-1", 8_000)] };
    const s = safeToSpend(w);
    expect(s.nextIncome).toBeNull();
    expect(s.untilDate).toBe("2026-12-31");
    expect(s.caption).toBe("until 31 Dec, the end of the month");
    expect(s.buffer.minor).toBe(0);
    expect(s.buffer.note).toContain("No complete month of spending");
    expect(s.amountMinor).toBe(rs(8_000));
    expect(s.slip.basis.join(" ")).toContain("No pay is scheduled in the next 92 days");
  });

  it("names non-salary pay, and covers today only when pay is due today", () => {
    const w = { ...blank(), accounts: [account("acc-1", 1_000)] };
    const freelance = safeToSpend({ ...w, incomeSources: [salary(9_000, "2026-12-15", { incomeType: "freelance", name: "Studio" })] });
    expect(freelance.caption).toBe("until Studio pay on 15 Dec");
    expect(freelance.untilDate).toBe("2026-12-14");
    const today = safeToSpend({ ...w, incomeSources: [salary(9_000, TODAY)] });
    expect(today.untilDate).toBe(TODAY);
    expect(today.days).toBe(1);
    expect(today.caption).toBe("for today, until salary arrives");
  });

  it("counts debt payments not already set up as commitments", () => {
    const w = steady();
    const loan = liability("Car loan", 80_000, { monthlyPaymentMinor: rs(2_000), nextDueDate: d("2026-12-25") });
    const paidCard = liability("Card", 0, {
      minimumDueMinor: rs(500),
      nextDueDate: d("2026-12-22"),
      linkedAccountId: "card",
      type: "credit_card",
    });
    const withDebts = { ...w, accounts: [...w.accounts, account("card", 0, { type: "credit_card" })], liabilities: [loan, paidCard] };
    expect(debtDues(withDebts)).toEqual([{ liabilityId: "Car loan", name: "Car loan", amountMinor: rs(2_000), nextDueDate: "2026-12-25" }]);
    expect(safeToSpend(withDebts).billsMinor).toBe(rs(3_000));
    // A loan-payment commitment for the same amount already schedules it.
    const scheduled = { ...withDebts, rules: [...w.rules, rule("r-emi", "Car EMI", 2_000, "2026-12-25", { kind: "loan_payment" })] };
    expect(debtDues(scheduled)).toEqual([]);
    expect(safeToSpend(scheduled).billsMinor).toBe(rs(3_000));
    // Debts with no due date or no payment entered are not guessed.
    expect(debtDues({ ...w, liabilities: [liability("Friend", 5_000)] })).toEqual([]);
    expect(planSetup(withDebts).rules.some((r) => r.id === "debt:Car loan")).toBe(true);
  });

  it("skips goals already topped up this month and goals that are achieved", () => {
    const w = {
      ...blank(),
      goals: [goal("Done", 1_000, 1_000, "2027-03-31"), goal("Ahead", 6_000, 3_000, "2027-02-28")],
      contributions: [contribution("Ahead", 3_000, "2026-12-02")],
    };
    // Ahead: (₹3,000 left + ₹3,000 put in) ÷ 3 months = ₹2,000 planned, already exceeded.
    expect(goalTopUps(w).topUps).toEqual([]);
  });

  it("matches the demo workspace: ₹24,102.35 until salary on 1 Jan", () => {
    const w = demoWorkspace(TODAY);
    const s = safeToSpend(w);
    expect(s.cashMinor).toBe(rs(53_800));
    expect(s.billsMinor).toBe(rs(1_199));
    expect(s.goalsMinor).toBe(rs(2_692.31) + rs(5_333.34));
    expect(s.buffer.minor).toBe(rs(20_473));
    expect(s.amountMinor).toBe(rs(24_102.35));
    expect(s.caption).toBe("until salary on 1 Jan");
    expect(overviewDecisions(w).safe.amountMinor).toBe(s.amountMinor);
  });

  it("has small helpers that behave", () => {
    expect(formatMonths(27_450)).toBe("2.7");
    expect(formatMonths(-5)).toBe("0.0");
    expect(formatMonths(60_000)).toBe("6.0");
    expect(previousMonthStart(d("2026-01-15"))).toBe("2025-12-01");
    expect(nextIncome(planSetup(blank()))).toBeNull();
    expect(safetyBuffer(blank(), 0).minor).toBe(0);
  });
});
