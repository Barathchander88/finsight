import { describe, expect, it } from "vitest";
import { toIsoDate } from "@/lib/finance/dates";
import {
  comparisonPeriod,
  fiscalYearRange,
  periodFromSearchParams,
  periodToSearchParams,
  resolvePeriod,
  validateCustomRange,
} from "@/lib/finance/periods";

const today = toIsoDate("2026-12-11");

describe("resolvePeriod", () => {
  it("this month is the whole calendar month", () => {
    expect(resolvePeriod("this-month", today)).toMatchObject({
      start: "2026-12-01",
      end: "2026-12-31",
      label: "December 2026",
      months: 1,
    });
  });

  it("previous month crosses a year boundary", () => {
    expect(resolvePeriod("previous-month", toIsoDate("2027-01-05"))).toMatchObject({
      start: "2026-12-01",
      end: "2026-12-31",
    });
  });

  it("last 3 and 6 months include the current month", () => {
    expect(resolvePeriod("last-3-months", today)).toMatchObject({
      start: "2026-10-01",
      end: "2026-12-31",
      label: "Oct – Dec 2026",
    });
    expect(resolvePeriod("last-6-months", toIsoDate("2027-02-14"))).toMatchObject({
      start: "2026-09-01",
      end: "2027-02-28",
      label: "Sep 2026 – Feb 2027",
    });
  });

  it("this year is January to December", () => {
    expect(resolvePeriod("this-year", today)).toMatchObject({ start: "2026-01-01", end: "2026-12-31", label: "2026" });
  });

  it("Indian financial year runs April to March", () => {
    expect(resolvePeriod("financial-year", today)).toMatchObject({
      start: "2026-04-01",
      end: "2027-03-31",
      label: "FY 2026–27",
    });
    expect(resolvePeriod("financial-year", toIsoDate("2027-03-31"))).toMatchObject({ start: "2026-04-01" });
    expect(resolvePeriod("financial-year", toIsoDate("2027-04-01"))).toMatchObject({ start: "2027-04-01" });
  });

  it("supports other fiscal-year starts", () => {
    expect(fiscalYearRange(today, 1)).toEqual({ start: "2026-01-01", end: "2026-12-31" });
    expect(fiscalYearRange(today, 7)).toEqual({ start: "2026-07-01", end: "2027-06-30" });
  });

  it("custom ranges are validated and fall back to this month when invalid", () => {
    expect(resolvePeriod("custom", today, { custom: { start: toIsoDate("2026-11-15"), end: toIsoDate("2026-12-10") } })).toMatchObject({
      preset: "custom",
      start: "2026-11-15",
      end: "2026-12-10",
      months: null,
    });
    expect(resolvePeriod("custom", today, { custom: { start: toIsoDate("2026-12-10"), end: toIsoDate("2026-11-15") } })).toMatchObject({
      preset: "this-month",
    });
  });
});

describe("validateCustomRange", () => {
  it("explains what is wrong", () => {
    expect(validateCustomRange(null)).toEqual({ ok: false, error: "Choose a start and end date" });
    expect(validateCustomRange({ start: toIsoDate("2020-01-01"), end: toIsoDate("2026-12-31") }).ok).toBe(false);
  });
});

describe("comparisonPeriod", () => {
  it("compares a month with the month before", () => {
    expect(comparisonPeriod(resolvePeriod("this-month", today))).toMatchObject({
      start: "2026-11-01",
      end: "2026-11-30",
      label: "November 2026",
    });
  });

  it("compares a financial year with the previous one", () => {
    expect(comparisonPeriod(resolvePeriod("financial-year", today))).toMatchObject({
      start: "2025-04-01",
      end: "2026-03-31",
      label: "FY 2025–26",
    });
  });

  it("compares a custom range with the same number of days before it", () => {
    const period = resolvePeriod("custom", today, {
      custom: { start: toIsoDate("2026-12-01"), end: toIsoDate("2026-12-10") },
    });
    expect(comparisonPeriod(period)).toMatchObject({ start: "2026-11-21", end: "2026-11-30" });
  });
});

describe("URL round trip", () => {
  it("keeps the selection in search params", () => {
    const params = periodToSearchParams("custom", { start: toIsoDate("2026-11-01"), end: toIsoDate("2026-11-30") });
    expect(periodFromSearchParams(Object.fromEntries(params))).toEqual({
      preset: "custom",
      custom: { start: "2026-11-01", end: "2026-11-30" },
    });
  });

  it("falls back to the default for junk", () => {
    expect(periodFromSearchParams({ period: "forever" }, "last-3-months")).toEqual({
      preset: "last-3-months",
      custom: null,
    });
  });
});
