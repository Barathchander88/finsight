import { describe, expect, it } from "vitest";
import { demoWorkspace } from "@/lib/dev/demo-data";
import type { IsoDate } from "@/lib/finance/dates";
import { buildReport } from "@/lib/reports/build";
import {
  activeShortcut,
  compareFromParams,
  csvCellText,
  displayCellText,
  periodParams,
  reportCsv,
  reportFilename,
  reportPeriodFromParams,
  reportPeriodShortcuts,
  reportQuery,
  reportTypeFromParams,
} from "@/lib/views/reports";

const today = "2026-12-11" as IsoDate;
const prefs = { defaultPeriod: "this-month", fiscalYearStartMonth: 4 };

describe("report URL state", () => {
  it("defaults to the statement and ignores unknown types", () => {
    expect(reportTypeFromParams({})).toBe("statement");
    expect(reportTypeFromParams({ type: "nonsense" })).toBe("statement");
    expect(reportTypeFromParams({ type: ["debt", "income"] })).toBe("debt");
  });

  it("compares only when asked", () => {
    expect(compareFromParams({})).toBe(false);
    expect(compareFromParams({ compare: "1" })).toBe(true);
    expect(compareFromParams({ compare: "yes" })).toBe(false);
  });

  it("treats a custom range that is exactly one financial year as that year", () => {
    const p = reportPeriodFromParams({ period: "custom", from: "2025-04-01", to: "2026-03-31" }, today, prefs);
    expect(p).toMatchObject({ preset: "financial-year", label: "FY 2025–26", months: 12 });
  });

  it("keeps other custom ranges custom and falls back on bad input", () => {
    expect(reportPeriodFromParams({ period: "custom", from: "2026-11-05", to: "2026-12-04" }, today, prefs).preset).toBe("custom");
    expect(reportPeriodFromParams({ period: "custom", from: "2026-12-31", to: "2026-01-01" }, today, prefs)).toMatchObject({
      start: "2026-12-01",
      end: "2026-12-31",
    });
  });

  it("offers this and last financial year shortcuts", () => {
    const s = reportPeriodShortcuts(today, 4);
    const lastFy = s.find((x) => x.id === "last-financial-year")!;
    expect(lastFy.params).toEqual({ period: "custom", from: "2025-04-01", to: "2026-03-31" });
    expect(s.find((x) => x.id === "financial-year")!.range).toEqual({ start: "2026-04-01", end: "2027-03-31" });
    expect(activeShortcut(reportPeriodFromParams(lastFy.params, today, prefs), s)).toBe("last-financial-year");
    expect(activeShortcut(reportPeriodFromParams({ period: "custom", from: "2026-11-05", to: "2026-12-04" }, today, prefs), s)).toBe(
      "custom",
    );
  });

  it("builds links that keep only report state", () => {
    expect(periodParams({ period: "custom", from: "2026-01-01", to: "2026-01-31", junk: "x" })).toEqual({
      period: "custom",
      from: "2026-01-01",
      to: "2026-01-31",
    });
    expect(reportQuery({ type: "income", period: { period: "this-month" }, compare: true })).toBe(
      "type=income&period=this-month&compare=1",
    );
    expect(reportQuery({ type: "income", period: {}, compare: false })).toBe("type=income");
  });
});

describe("report cells and CSV", () => {
  it("writes plain decimals so spreadsheets can sum them", () => {
    expect(csvCellText(1_234_550, "money", "INR")).toBe("12345.50");
    expect(csvCellText(-5, "money", "INR")).toBe("-0.05");
    expect(csvCellText(5091, "percent", "INR")).toBe("50.91");
    expect(csvCellText(null, "money", "INR")).toBe("");
    expect(csvCellText("Food", "text", "INR")).toBe("Food");
  });

  it("formats cells for the screen", () => {
    expect(displayCellText(null, "money", { dateFormat: "D MMM YYYY" })).toBe("—");
    expect(displayCellText(5091, "percent", { dateFormat: "D MMM YYYY" })).toBe("50.9%");
    expect(displayCellText("2026-12-01", "date", { dateFormat: "DD/MM/YYYY" })).toBe("01/12/2026");
    expect(displayCellText(1234, "count", { dateFormat: "D MMM YYYY" })).toBe("1,234");
  });

  it("exports a December statement whose totals match the overview", () => {
    const w = demoWorkspace(today);
    const doc = buildReport(w, "statement", reportPeriodFromParams({ period: "this-month" }, today, prefs), "2026-12-11T10:00:00.000Z");
    const csv = reportCsv(doc);
    expect(csv.charCodeAt(0)).toBe(0xfeff);
    const lines = csv.slice(1).split("\r\n");
    expect(lines[0]).toBe("Monthly statement · December 2026");
    expect(lines).toContain("Expenses,16200.00,15600.00");
    expect(lines).toContain("Closing cash,53800.00");
    expect(reportFilename(doc)).toBe("finsight-statement-2026-12-01-to-2026-12-31.csv");
  });
});
