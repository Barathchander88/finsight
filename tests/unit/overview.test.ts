import { describe, expect, it } from "vitest";
import { demoDataset } from "@/lib/dev/demo-data";
import type { IsoDate } from "@/lib/finance/dates";
import { resolvePeriod } from "@/lib/finance/periods";
import { buildOverview } from "@/lib/overview/build-overview";
import { resolveOnboardingStep } from "@/lib/onboarding/step";

const rupees = (n: number) => n * 100;
const today = "2026-12-11" as IsoDate;

function overview(empty = false) {
  const demo = demoDataset(today);
  return buildOverview({
    today,
    currency: "INR",
    period: resolvePeriod("this-month", today),
    accounts: empty ? [] : demo.accounts,
    entries: empty ? [] : demo.entries,
    holdings: empty ? [] : demo.holdings,
    liabilities: empty ? [] : demo.liabilities,
    incomeSources: empty ? [] : demo.incomeSources,
    rules: empty ? [] : demo.rules,
    goals: empty ? [] : demo.goals,
  });
}

describe("buildOverview with the PRD §32 sample data", () => {
  const data = overview();
  const kpi = (key: string) => data.kpis.find((k) => k.key === key)!;

  it("totals posted income and expenses, leaving out the card payment transfer", () => {
    expect(kpi("income").value).toBe(rupees(33_000));
    expect(kpi("expenses").value).toBe(rupees(16_200));
    expect(kpi("netSavings").value).toBe(rupees(16_800));
    // 16,800 ÷ 33,000 = 50.909…% → 5091 basis points (half-even).
    expect(kpi("savingsRate").value).toBe(5091);
  });

  it("counts the credit-card debt once in net worth", () => {
    expect(data.netWorth.assetsMinor).toBe(rupees(64_300));
    expect(data.netWorth.liabilitiesMinor).toBe(rupees(4_000));
    expect(data.netWorth.netWorthMinor).toBe(rupees(60_300));
    expect(kpi("netWorth").value).toBe(rupees(60_300));
  });

  it("projects month end from cash now, pay still expected and commitments still due", () => {
    expect(data.monthEnd.cashNowMinor).toBe(rupees(53_800));
    expect(data.restOfMonth.expectedIncomeMinor).toBe(0); // salary lands on 1 Jan
    expect(data.restOfMonth.scheduledOutflowMinor).toBe(rupees(1_199)); // streaming 14 Dec + utilities 20 Dec
    expect(data.monthEnd.projectedMinor).toBe(rupees(52_601));
    expect(data.restOfMonthSlip.lines.at(-1)?.minor).toBe(rupees(52_601));
  });

  it("lists the next 30 days in date order and leaves irregular income unprojected", () => {
    expect(data.upcoming.events.map((e) => [e.date, e.label])).toEqual([
      ["2026-12-14", "Streaming subscription"],
      ["2026-12-20", "Electricity & internet"],
      ["2027-01-01", "Acme Technologies"],
      ["2027-01-05", "Rent"],
    ]);
    // 30 days = 11 Dec to 9 Jan inclusive; family support on 10 Jan falls outside.
    expect(data.upcoming.window).toEqual({ start: "2026-12-11", end: "2027-01-09" });
    expect(data.upcoming.irregularSources).toEqual(["Freelance clients"]);
  });

  it("never fills remaining budget without budgets", () => {
    expect(kpi("remainingBudget").value).toBeNull();
  });

  it("works out the goal plan, counting the current month", () => {
    const [goal] = data.goals;
    expect(goal?.progress.progress).toEqual({ available: true, basisPoints: 3000 });
    // ₹35,000 over Dec 2026 → Dec 2027 = 13 months, rounded up to the paisa.
    expect(goal?.progress.monthsLeft).toBe(13);
    expect(goal?.progress.requiredMonthlyMinor).toBe(269_231);
  });
});

describe("buildOverview for a new account", () => {
  const data = overview(true);

  it("shows empty states instead of zeros that look like facts", () => {
    expect(data.isEmpty).toBe(true);
    for (const kpi of data.kpis.filter((k) => k.key !== "netWorth")) {
      expect(kpi.value, kpi.key).toBeNull();
      expect(kpi.emptyReason, kpi.key).toBeTruthy();
    }
    expect(data.upcoming.events).toEqual([]);
  });
});

describe("resolveOnboardingStep", () => {
  it("never skips past the furthest step reached", () => {
    expect(resolveOnboardingStep("6", 3)).toBe(3);
    expect(resolveOnboardingStep("2", 5)).toBe(2);
    expect(resolveOnboardingStep(undefined, 4)).toBe(4);
    expect(resolveOnboardingStep("abc", 2)).toBe(2);
    expect(resolveOnboardingStep(["9"], 7)).toBe(7);
    expect(resolveOnboardingStep("0", 7)).toBe(1);
  });
});
