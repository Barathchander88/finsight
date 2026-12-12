import { describe, expect, it } from "vitest";
import { cashPlan, expectedIncome } from "@/lib/calculations/cash-plan";
import { goalProgress } from "@/lib/calculations/goals";
import { accountBalance, periodTotals } from "@/lib/calculations/ledger";
import { netWorth } from "@/lib/calculations/net-worth";
import type { AccountInput, IncomeSourceInput, LedgerEntryInput, RecurringRuleInput } from "@/lib/calculations/types";
import { toIsoDate } from "@/lib/finance/dates";

const d = toIsoDate;
const december = { start: d("2026-12-01"), end: d("2026-12-31") };

const bank: AccountInput = {
  id: "bank",
  name: "Primary Bank",
  type: "savings",
  nature: "asset",
  currency: "INR",
  openingBalanceMinor: 2_500_000,
  openingBalanceDate: d("2026-11-30"),
  isActive: true,
};

const card: AccountInput = {
  id: "card",
  name: "Credit Card",
  type: "credit_card",
  nature: "liability",
  currency: "INR",
  openingBalanceMinor: 0,
  openingBalanceDate: d("2026-11-30"),
  isActive: true,
};

let seq = 0;
function entry(
  partial: Partial<LedgerEntryInput> & Pick<LedgerEntryInput, "type" | "accountId" | "amountMinor" | "accountDeltaMinor">,
): LedgerEntryInput {
  seq += 1;
  return { id: `t${seq}`, status: "posted", date: d("2026-12-10"), categoryId: null, ...partial };
}

describe("periodTotals", () => {
  it("counts income and expenses, ignores transfers and adjustments", () => {
    const entries = [
      entry({ type: "income", accountId: "bank", amountMinor: 2_800_000, accountDeltaMinor: 2_800_000 }),
      entry({ type: "expense", accountId: "bank", amountMinor: 670_000, accountDeltaMinor: -670_000 }),
      entry({ type: "transfer", accountId: "bank", amountMinor: 100_000, accountDeltaMinor: -100_000 }),
      entry({ type: "adjustment", accountId: "bank", amountMinor: 5_000, accountDeltaMinor: 5_000 }),
    ];
    const totals = periodTotals(entries, december);
    expect(totals.incomeMinor).toBe(2_800_000);
    expect(totals.expensesMinor).toBe(670_000);
    expect(totals.netSavingsMinor).toBe(2_130_000);
    expect(totals.savingsRate).toEqual({ available: true, basisPoints: 7607 });
    expect(totals.transferEntries).toBe(1);
  });

  it("CRITICAL: a card purchase is one expense; paying the card is a transfer, not a second expense", () => {
    const entries = [
      // ₹1,000 spent on the card: an expense that raises what is owed on the card.
      entry({ type: "expense", accountId: "card", amountMinor: 100_000, accountDeltaMinor: 100_000 }),
      // Paying the card from the bank: two legs of one transfer.
      entry({ type: "transfer", accountId: "bank", amountMinor: 100_000, accountDeltaMinor: -100_000, date: d("2026-12-20") }),
      entry({ type: "transfer", accountId: "card", amountMinor: 100_000, accountDeltaMinor: -100_000, date: d("2026-12-20") }),
    ];
    const totals = periodTotals(entries, december);
    expect(totals.expensesMinor).toBe(100_000);
    expect(totals.incomeMinor).toBe(0);
    expect(accountBalance(card, entries).balanceMinor).toBe(0);
    expect(accountBalance(bank, entries).balanceMinor).toBe(2_400_000);
  });

  it("refunds reduce expenses", () => {
    const entries = [
      entry({ type: "expense", accountId: "bank", amountMinor: 400_000, accountDeltaMinor: -400_000 }),
      entry({ type: "refund", accountId: "bank", amountMinor: 50_000, accountDeltaMinor: 50_000 }),
    ];
    const totals = periodTotals(entries, december);
    expect(totals.grossExpensesMinor).toBe(400_000);
    expect(totals.refundsMinor).toBe(50_000);
    expect(totals.expensesMinor).toBe(350_000);
  });

  it("keeps pending and deleted entries out", () => {
    const entries = [
      entry({ type: "income", accountId: "bank", amountMinor: 100, accountDeltaMinor: 100, status: "pending" }),
      entry({ type: "expense", accountId: "bank", amountMinor: 100, accountDeltaMinor: -100, deleted: true }),
      entry({ type: "income", accountId: "bank", amountMinor: 999, accountDeltaMinor: 999, date: d("2027-01-01") }),
    ];
    const totals = periodTotals(entries, december);
    expect(totals.incomeMinor).toBe(0);
    expect(totals.expensesMinor).toBe(0);
    expect(totals.pendingEntries).toBe(1);
  });

  it("a zero-income period has an unavailable savings rate, not NaN", () => {
    const totals = periodTotals([entry({ type: "expense", accountId: "bank", amountMinor: 100, accountDeltaMinor: -100 })], december);
    expect(totals.netSavingsMinor).toBe(-100);
    expect(totals.savingsRate).toEqual({ available: false, reason: "zero-denominator" });
  });
});

describe("accountBalance", () => {
  it("only counts posted entries dated after the opening balance date", () => {
    const entries = [
      entry({ type: "expense", accountId: "bank", amountMinor: 1_000, accountDeltaMinor: -1_000, date: d("2026-11-30") }),
      entry({ type: "income", accountId: "bank", amountMinor: 5_000, accountDeltaMinor: 5_000, date: d("2026-12-01") }),
      entry({ type: "expense", accountId: "bank", amountMinor: 2_000, accountDeltaMinor: -2_000, status: "pending" }),
    ];
    expect(accountBalance(bank, entries)).toEqual({
      accountId: "bank",
      openingMinor: 2_500_000,
      creditsMinor: 5_000,
      debitsMinor: 0,
      balanceMinor: 2_505_000,
      pendingDeltaMinor: -2_000,
    });
  });

  it("can go negative and says so", () => {
    const overdrawn = { ...bank, openingBalanceMinor: 1_000 };
    const entries = [entry({ type: "expense", accountId: "bank", amountMinor: 5_000, accountDeltaMinor: -5_000 })];
    expect(accountBalance(overdrawn, entries).balanceMinor).toBe(-4_000);
  });
});

describe("netWorth", () => {
  it("assets minus liabilities, counting a card debt once and holdings at value", () => {
    const result = netWorth({
      baseCurrency: "INR",
      accounts: [bank, { ...card, openingBalanceMinor: 500_000 }],
      entries: [],
      holdings: [
        { id: "mf", name: "Mutual Funds", investedMinor: 1_000_000, currentValueMinor: 1_050_000, valuationDate: d("2026-12-01") },
      ],
      liabilities: [{ id: "debt", name: "Credit Card", outstandingMinor: 500_000, linkedAccountId: "card" }],
    });
    expect(result.assetsMinor).toBe(3_550_000);
    expect(result.liabilitiesMinor).toBe(500_000);
    expect(result.netWorthMinor).toBe(3_050_000);
    expect(result.notes).toContain("1 debt is the same money as a credit-card balance and is counted once.");
  });

  it("counts an unvalued holding at cost and flags it", () => {
    const result = netWorth({
      baseCurrency: "INR",
      accounts: [],
      entries: [],
      holdings: [{ id: "fd", name: "Fixed Deposit", investedMinor: 500_000, currentValueMinor: null, valuationDate: null }],
      liabilities: [{ id: "loan", name: "Education loan", outstandingMinor: 200_000, linkedAccountId: null }],
    });
    expect(result.netWorthMinor).toBe(300_000);
    expect(result.assets[0]?.note).toMatch(/Valued at cost/);
    expect(result.notes[0]).toMatch(/counted at the amount invested/);
  });

  it("skips inactive accounts and other currencies (no silent FX)", () => {
    const result = netWorth({
      baseCurrency: "INR",
      accounts: [bank, { ...bank, id: "old", isActive: false }, { ...bank, id: "usd", name: "US account", currency: "USD" }],
      entries: [],
      holdings: [],
      liabilities: [],
    });
    expect(result.assetsMinor).toBe(2_500_000);
    expect(result.excludedForeignCurrency).toEqual(["US account"]);
  });
});

describe("goalProgress", () => {
  const goal = { id: "g", name: "Emergency fund", targetMinor: 5_000_000, currentMinor: 1_000_000, targetDate: d("2027-03-31") };

  it("computes progress, remaining and the monthly amount (rounded up)", () => {
    expect(goalProgress(goal, d("2026-12-11"))).toEqual({
      goalId: "g",
      progress: { available: true, basisPoints: 2000 },
      progressBarBp: 2000,
      remainingMinor: 4_000_000,
      monthsLeft: 4,
      requiredMonthlyMinor: 1_000_000,
      status: "in-progress",
    });
    expect(goalProgress({ ...goal, targetDate: d("2027-01-15") }, d("2026-12-11")).requiredMonthlyMinor).toBe(2_000_000);
    expect(
      goalProgress({ ...goal, currentMinor: 0, targetMinor: 1_000, targetDate: d("2027-02-01") }, d("2026-12-11")).requiredMonthlyMinor,
    ).toBe(334);
  });

  it("handles achieved, overdue and open-ended goals", () => {
    expect(goalProgress({ ...goal, currentMinor: 6_000_000 }, d("2026-12-11"))).toMatchObject({
      status: "achieved",
      remainingMinor: 0,
      progressBarBp: 10_000,
    });
    expect(goalProgress({ ...goal, targetDate: d("2026-11-30") }, d("2026-12-11"))).toMatchObject({
      status: "overdue",
      requiredMonthlyMinor: 4_000_000,
    });
    expect(goalProgress({ ...goal, targetDate: null }, d("2026-12-11"))).toMatchObject({
      status: "no-deadline",
      requiredMonthlyMinor: null,
    });
  });
});

describe("cashPlan", () => {
  const salary: IncomeSourceInput = {
    id: "salary",
    name: "Salary",
    netAmountMinor: 2_800_000,
    frequency: "fortnightly",
    nextExpectedDate: d("2026-12-18"),
    config: {},
    isActive: true,
  };
  const freelance: IncomeSourceInput = { ...salary, id: "fl", name: "Freelance", frequency: "irregular", nextExpectedDate: null };
  const rent: RecurringRuleInput = {
    id: "rent",
    title: "Rent",
    amountMinor: 670_000,
    direction: "outflow",
    frequency: "monthly",
    nextDueDate: d("2027-01-05"),
    endDate: null,
    config: {},
    isActive: true,
  };

  it("projects only from the next expected/due date and never projects irregular income", () => {
    const plan = cashPlan({ start: d("2026-12-11"), end: d("2027-01-09") }, [salary, freelance], [rent]);
    expect(plan.events.map((e) => `${e.date} ${e.kind} ${e.label}`)).toEqual([
      "2026-12-18 income Salary",
      "2027-01-01 income Salary",
      "2027-01-05 commitment Rent",
    ]);
    expect(plan.expectedIncomeMinor).toBe(5_600_000);
    expect(plan.scheduledOutflowMinor).toBe(670_000);
    expect(plan.uncommittedMinor).toBe(4_930_000);
    expect(plan.irregularSources).toEqual(["Freelance"]);
  });

  it("reports misconfigured items instead of crashing", () => {
    const broken: IncomeSourceInput = { ...salary, id: "x", name: "Broken", frequency: "custom", config: {} };
    const plan = cashPlan(december, [broken], []);
    expect(plan.skipped).toEqual(["Broken"]);
    expect(plan.events).toEqual([]);
  });
});

describe("expectedIncome", () => {
  it("multiplies the net amount by the number of paydays in the range", () => {
    const source: IncomeSourceInput = {
      id: "s",
      name: "Salary",
      netAmountMinor: 1_400_000,
      frequency: "fortnightly",
      nextExpectedDate: d("2027-01-01"),
      config: {},
      isActive: true,
    };
    expect(expectedIncome(source, { start: d("2027-01-01"), end: d("2027-01-31") })).toEqual({
      dates: ["2027-01-01", "2027-01-15", "2027-01-29"],
      totalMinor: 4_200_000,
    });
  });
});
