/** Investments view model and holding schemas, on the sample data for 11 Dec 2026. */
import { describe, expect, it } from "vitest";
import { demoWorkspace } from "@/lib/dev/demo-data";
import type { IsoDate } from "@/lib/finance/dates";
import { holdingFormSchema, unitsField, valuationFormSchema } from "@/lib/validation/investments";
import { investmentsView } from "@/lib/views/investments";

const rupees = (n: number) => n * 100;
const today = "2026-12-11" as IsoDate;

describe("investmentsView on the sample data", () => {
  const v = investmentsView(demoWorkspace(today));

  it("totals invested, value and simple gain", () => {
    expect(v.portfolio.investedMinor).toBe(rupees(10_000));
    expect(v.portfolio.valueMinor).toBe(rupees(10_500));
    expect(v.portfolio.gainMinor).toBe(rupees(500));
    expect(v.portfolio.simpleReturn).toEqual({ available: true, basisPoints: 500 });
  });

  it("labels allocation slices by asset type with shares that add to 100%", () => {
    expect(v.slices).toEqual([{ id: "mutual_fund", label: "Mutual fund", minor: rupees(10_500), shareBp: 10_000, count: 2 }]);
    expect(v.holdings.get("hold-index")?.units).toBe("38.42710000");
  });

  it("counts an unvalued holding at cost and leaves it out of the return", () => {
    const w = demoWorkspace(today);
    w.holdings.push({
      id: "hold-fd",
      name: "FD",
      assetType: "fixed_deposit",
      institution: null,
      investmentDate: null,
      units: null,
      investedMinor: rupees(5_000),
      currentValueMinor: null,
      valuationDate: null,
      notes: null,
    });
    const p = investmentsView(w).portfolio;
    expect(p.valueMinor).toBe(rupees(15_500));
    expect(p.gainMinor).toBe(rupees(500));
    expect(p.unvaluedCount).toBe(1);
    expect(investmentsView(w).slices.map((s) => s.label)).toEqual(["Mutual fund", "Fixed deposit"]);
  });
});

describe("holding schemas", () => {
  const base = {
    name: "Gold ETF",
    assetType: "etf",
    invested: "12,000",
    currentValue: "",
    valuationDate: "",
    units: "",
    investmentDate: "",
    notes: "",
  };

  it("maps a holding to database columns", () => {
    const r = holdingFormSchema.parse({ ...base, currentValue: "12,345.67", valuationDate: "2026-12-01", units: "1,234.5" });
    expect(r).toMatchObject({
      investment_name: "Gold ETF",
      asset_type: "etf",
      invested_amount_minor: rupees(12_000),
      current_value_minor: 1_234_567,
      valuation_date: "2026-12-01",
      units: "1234.5",
      institution: null,
    });
  });

  it("needs a value and its date together", () => {
    expect(holdingFormSchema.safeParse({ ...base, currentValue: "100" }).error?.issues[0]?.path).toEqual(["valuationDate"]);
    expect(holdingFormSchema.safeParse({ ...base, valuationDate: "2026-12-01" }).error?.issues[0]?.path).toEqual(["currentValue"]);
    expect(holdingFormSchema.parse(base).current_value_minor).toBeNull();
  });

  it("keeps units as exact text and refuses zero or too many decimals", () => {
    expect(unitsField.parse("0.00000001")).toBe("0.00000001");
    expect(unitsField.parse("")).toBeNull();
    expect(unitsField.safeParse("0").success).toBe(false);
    expect(unitsField.safeParse("1.123456789").success).toBe(false);
    expect(unitsField.safeParse("-3").success).toBe(false);
  });

  it("valuation updates need a value and a date", () => {
    expect(valuationFormSchema.parse({ currentValue: "6,450", valuationDate: "2026-12-01" })).toEqual({
      current_value_minor: rupees(6_450),
      valuation_date: "2026-12-01",
    });
    expect(valuationFormSchema.safeParse({ currentValue: "6,450", valuationDate: "" }).success).toBe(false);
  });
});
