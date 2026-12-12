/** Goals view model and contribution schema, on the sample data for 11 Dec 2026. */
import { describe, expect, it } from "vitest";
import type { GoalContribution } from "@/lib/data/rows";
import { demoWorkspace } from "@/lib/dev/demo-data";
import type { IsoDate } from "@/lib/finance/dates";
import { contributionFormSchema } from "@/lib/validation/goals";
import { goalFormSchema } from "@/lib/validation/setup";
import { averageMonthly, estimatedCompletion, goalsView, paceWindow } from "@/lib/views/goals";

const rupees = (n: number) => n * 100;
const today = "2026-12-11" as IsoDate;
const w = demoWorkspace(today);
const c = (amount: number, date: string): GoalContribution => ({
  id: date + amount,
  goalId: "g",
  amountMinor: rupees(amount),
  date: date as IsoDate,
  sourceAccountId: null,
  notes: null,
});

describe("goal pace", () => {
  it("uses the last three full calendar months", () => {
    expect(paceWindow(today)).toEqual({ start: "2026-09-01", end: "2026-11-30" });
    expect(paceWindow("2026-01-05" as IsoDate)).toEqual({ start: "2025-10-01", end: "2025-12-31" });
  });

  it("nets withdrawals, rounds down to the paisa and ignores contributions outside the window", () => {
    const window = paceWindow(today);
    expect(averageMonthly([c(10_000, "2026-09-03"), c(12_000, "2026-10-03"), c(-2_000, "2026-11-20")], window)).toBe(666_666);
    expect(averageMonthly([c(5_000, "2026-08-31"), c(5_000, "2026-12-01")], window)).toBeNull();
    expect(averageMonthly([c(1, "2026-10-01")], window)).toBe(33); // ₹1 ÷ 3 = 33 paise, never 34
  });

  it("estimates the completion month counting this month first, and gives none without a positive pace", () => {
    expect(estimatedCompletion(rupees(35_000), rupees(5_000), today)).toBe("2027-06-01");
    expect(estimatedCompletion(rupees(5_000), rupees(5_000), today)).toBe("2026-12-01");
    expect(estimatedCompletion(rupees(1_000), 0, today)).toBeNull();
    expect(estimatedCompletion(rupees(1_000), -100, today)).toBeNull();
    expect(estimatedCompletion(rupees(1_000), null, today)).toBeNull();
    expect(estimatedCompletion(rupees(1_000_000_000), 1, today)).toBeNull();
    expect(estimatedCompletion(0, null, today)).toBe("2026-12-01");
  });
});

describe("goalsView on the sample data", () => {
  const v = goalsView(w);

  it("splits goals into in progress and achieved, high priority first", () => {
    expect(v.active.map((g) => g.goal.id)).toEqual(["goal-emergency", "goal-laptop"]);
    expect(v.achieved.map((g) => g.goal.id)).toEqual(["goal-goa"]);
    expect(v.paused).toEqual([]);
    expect(v.archived).toEqual([]);
  });

  it("adds up saved, target and remaining amounts", () => {
    expect(v.savedMinor).toBe(rupees(15_000 + 32_000 + 25_000));
    expect(v.targetMinor).toBe(rupees(50_000 + 80_000 + 25_000));
    expect(v.remainingMinor).toBe(rupees(35_000 + 48_000));
  });

  it("works out each goal's pace and whether it is on track", () => {
    const [emergency, laptop] = v.active;
    expect(emergency?.averageMonthlyMinor).toBe(rupees(5_000));
    expect(emergency?.estimatedMonth).toBe("2027-06-01");
    expect(emergency?.onTrack).toBe(true);
    expect(laptop?.averageMonthlyMinor).toBe(666_666);
    expect(laptop?.estimatedMonth).toBe("2027-07-01"); // ₹48,000 ÷ ₹6,666.66 → 8 months
    expect(laptop?.onTrack).toBe(true);
    expect(laptop?.contributions[0]?.amountMinor).toBe(rupees(-2_000)); // newest first
  });

  it("sums the monthly amount needed across goals with a deadline", () => {
    const needed = v.active.map((g) => g.progress.requiredMonthlyMinor ?? 0).reduce((a, b) => a + b, 0);
    expect(v.requiredMonthlyMinor).toBe(needed);
    expect(v.requiredMonthlyMinor).toBeGreaterThan(0);
  });

  it("flags a goal behind pace and keeps archived goals out of totals", () => {
    const ws = demoWorkspace(today);
    ws.goals = ws.goals.map((g) =>
      g.id === "goal-laptop"
        ? { ...g, targetDate: "2027-01-31" as IsoDate }
        : g.id === "goal-goa"
          ? { ...g, status: "archived" as const }
          : g,
    );
    const view = goalsView(ws);
    expect(view.active.find((g) => g.goal.id === "goal-laptop")?.onTrack).toBe(false);
    expect(view.archived.map((g) => g.goal.id)).toEqual(["goal-goa"]);
    expect(view.savedMinor).toBe(rupees(15_000 + 32_000));
  });
});

describe("contribution schema", () => {
  it("signs withdrawals negative and maps 'none' to no account", () => {
    const r = contributionFormSchema.parse({
      goalId: "g",
      kind: "withdraw",
      amount: "1,500.50",
      date: "2026-12-01",
      accountId: "none",
      notes: "",
    });
    expect(r).toEqual({ goalId: "g", amountMinor: -150_050, date: "2026-12-01", accountId: null, notes: null });
  });

  it("refuses zero, bad dates and foreign ids", () => {
    expect(contributionFormSchema.safeParse({ goalId: "g", kind: "add", amount: "0", date: "2026-12-01" }).success).toBe(false);
    expect(contributionFormSchema.safeParse({ goalId: "g", kind: "add", amount: "10", date: "11/12/2026" }).success).toBe(false);
    expect(
      contributionFormSchema.safeParse({ goalId: "g", kind: "add", amount: "10", date: "2026-12-01", accountId: "acc 1'; drop" }).success,
    ).toBe(false);
  });

  it("goal edits reuse the goal schema", () => {
    const r = goalFormSchema.parse({ name: "Bike", category: "vehicle", target: "90000", saved: "", targetDate: "", priority: "high" });
    expect(r.target_amount_minor).toBe(rupees(90_000));
    expect(r.target_date).toBeNull();
  });
});
