import { describe, expect, it } from "vitest";
import { demoWorkspace } from "@/lib/dev/demo-data";
import type { IsoDate } from "@/lib/finance/dates";
import {
  adjustmentsFromWhatIf,
  EMPTY_WHAT_IF,
  emergencyFor,
  forecastChartRows,
  forecastSetup,
  horizonFromParams,
  runForecast,
  whatIfSchema,
} from "@/lib/views/forecast";

const today = "2026-12-11" as IsoDate;
const w = demoWorkspace(today);
const rupees = (n: number) => n * 100;

describe("forecast setup", () => {
  it("reads the horizon from the URL, defaulting to 30 days", () => {
    expect(horizonFromParams({})).toBe(30);
    expect(horizonFromParams({ days: "90" })).toBe(90);
    expect(horizonFromParams({ days: "45" })).toBe(30);
  });

  it("starts from cash held today and survives a JSON round trip", () => {
    const setup = forecastSetup(w);
    expect(setup.startingCashMinor).toBe(rupees(53_800));
    expect(setup.salarySourceIds.length).toBe(1);
    expect(setup.rules.some((r) => !r.isActive)).toBe(true); // the paused insurance rule
    const copy = JSON.parse(JSON.stringify(setup)) as typeof setup;
    expect(runForecast(copy, 30)).toEqual(runForecast(setup, 30));
  });

  it("closing cash = start + income − scheduled − everyday, for every scenario", () => {
    const f = runForecast(forecastSetup(w), 90);
    for (const s of Object.values(f.scenarios)) {
      expect(s.closingMinor).toBe(f.startingCashMinor + s.incomeMinor - s.scheduledOutMinor - s.everydayMinor);
    }
    expect(forecastChartRows(f)).toHaveLength(90);
    expect(forecastChartRows(f)[0]!.day).toBe("11 Dec");
  });

  it("treats an empty workspace as nothing to project", () => {
    expect(forecastSetup({ ...w, accounts: [] }).empty).toBe(true);
  });
});

describe("what-if", () => {
  it("parses percentages and money without floats", () => {
    const v = whatIfSchema.parse({
      ...EMPTY_WHAT_IF,
      incomeChangePercent: "-12.5",
      extraMonthlySpending: "2,500",
      oneOffAmount: "60000",
      oneOffDate: "2026-12-20",
      oneOffLabel: "Laptop",
    });
    expect(adjustmentsFromWhatIf(v)).toEqual({
      incomeChangeBp: -1250,
      extraMonthlySpendingMinor: rupees(2_500),
      oneOff: { date: "2026-12-20", amountMinor: rupees(60_000), label: "Laptop" },
    });
  });

  it("returns no adjustments for an empty form", () => {
    expect(adjustmentsFromWhatIf(whatIfSchema.parse(EMPTY_WHAT_IF))).toBeUndefined();
  });

  it("rejects bad input", () => {
    expect(whatIfSchema.safeParse({ ...EMPTY_WHAT_IF, incomeChangePercent: "150" }).success).toBe(false);
    expect(whatIfSchema.safeParse({ ...EMPTY_WHAT_IF, incomeChangePercent: "ten" }).success).toBe(false);
    expect(whatIfSchema.safeParse({ ...EMPTY_WHAT_IF, oneOffAmount: "500" }).success).toBe(false); // no date
    expect(whatIfSchema.safeParse({ ...EMPTY_WHAT_IF, extraMonthlySpending: "-5" }).success).toBe(false);
  });

  it("a one-off lowers every scenario's closing cash by exactly its amount", () => {
    const setup = forecastSetup(w);
    const base = runForecast(setup, 30);
    const withLaptop = runForecast(setup, 30, { oneOff: { date: "2026-12-20" as IsoDate, amountMinor: rupees(60_000), label: "laptop" } });
    for (const k of ["expected", "conservative", "optimistic"] as const) {
      expect(base.scenarios[k].closingMinor - withLaptop.scenarios[k].closingMinor).toBe(rupees(60_000));
    }
    expect(withLaptop.scenarios.expected.shortfallDate).toBe("2026-12-20");
  });
});

describe("emergency fund", () => {
  it("divides cash today by the average of recent complete months", () => {
    const e = emergencyFor(w);
    expect(e.liquidMinor).toBe(rupees(53_800));
    expect(e.monthsUsed).toBeGreaterThan(0);
    expect(e.coverage.available).toBe(true);
    expect(e.targetMinor).toBe(e.monthlyEssentialMinor * 6);
  });
});
