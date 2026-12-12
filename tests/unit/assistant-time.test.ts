/**
 * Ask FinSight: time phrases → date ranges in the user's own calendar.
 * Today is fixed at Friday 11 Dec 2026; the financial year starts in April
 * unless a test says otherwise.
 */
import { describe, expect, it } from "vitest";
import { findRanges, lastFullMonths, parseDay, parseRange, previousRange, stripTimePhrases } from "@/lib/assistant/time";
import { normalise } from "@/lib/assistant/text";
import type { IsoDate } from "@/lib/finance/dates";

const today = "2026-12-11" as IsoDate;
const range = (q: string, fy = 4) => {
  const r = parseRange(normalise(q), today, fy);
  return [r.start, r.end];
};

describe("assistant time phrases", () => {
  it("defaults to this month", () => {
    expect(range("how much did I spend")).toEqual(["2026-12-01", "2026-12-31"]);
    expect(parseRange("how much", today).explicit).toBe(false);
  });

  it("reads days, weeks and months relative to today", () => {
    expect(range("today")).toEqual(["2026-12-11", "2026-12-11"]);
    expect(range("yesterday")).toEqual(["2026-12-10", "2026-12-10"]);
    expect(range("this week")).toEqual(["2026-12-07", "2026-12-13"]);
    expect(range("last week")).toEqual(["2026-11-30", "2026-12-06"]);
    expect(range("this month")).toEqual(["2026-12-01", "2026-12-31"]);
    expect(range("last month")).toEqual(["2026-11-01", "2026-11-30"]);
  });

  it("takes a month without a year as its most recent occurrence", () => {
    expect(range("in October")).toEqual(["2026-10-01", "2026-10-31"]);
    expect(range("in december")).toEqual(["2026-12-01", "2026-12-31"]);
    // January 2027 hasn't started, so "January" is January 2026.
    expect(range("spent in january")).toEqual(["2026-01-01", "2026-01-31"]);
    expect(range("Oct 2025")).toEqual(["2025-10-01", "2025-10-31"]);
    expect(range("may 2026")).toEqual(["2026-05-01", "2026-05-31"]);
  });

  it("doesn't read the verb 'may' as a month", () => {
    expect(parseRange(normalise("may I afford a phone"), today).explicit).toBe(false);
    expect(range("spent in may")).toEqual(["2026-05-01", "2026-05-31"]);
  });

  it("counts 'last N months' as whole months before this one, and days or weeks back from today", () => {
    expect(range("last 7 days")).toEqual(["2026-12-05", "2026-12-11"]);
    expect(range("last 3 months")).toEqual(["2026-09-01", "2026-11-30"]);
    expect(range("past 2 weeks")).toEqual(["2026-11-28", "2026-12-11"]);
  });

  it("uses the profile's financial-year start", () => {
    expect(range("this FY")).toEqual(["2026-04-01", "2027-03-31"]);
    expect(range("this financial year")).toEqual(["2026-04-01", "2027-03-31"]);
    expect(range("last fy")).toEqual(["2025-04-01", "2026-03-31"]);
    expect(range("this fy", 1)).toEqual(["2026-01-01", "2026-12-31"]);
    expect(range("this fy", 7)).toEqual(["2026-07-01", "2027-06-30"]);
    expect(range("this year")).toEqual(["2026-01-01", "2026-12-31"]);
    expect(range("last year")).toEqual(["2025-01-01", "2025-12-31"]);
  });

  it("reads since, day spans and between", () => {
    expect(range("since 1 Nov")).toEqual(["2026-11-01", "2026-12-11"]);
    expect(range("1-15 Nov")).toEqual(["2026-11-01", "2026-11-15"]);
    expect(range("1–15 nov")).toEqual(["2026-11-01", "2026-11-15"]);
    expect(range("between 3 oct and 20 oct")).toEqual(["2026-10-03", "2026-10-20"]);
    expect(range("from 2026-09-01 to 2026-09-15")).toEqual(["2026-09-01", "2026-09-15"]);
  });

  it("parses single days in several shapes", () => {
    expect(parseDay("2026-11-05", today)).toBe("2026-11-05");
    expect(parseDay("5/11/2026", today)).toBe("2026-11-05");
    expect(parseDay("5 nov", today)).toBe("2026-11-05");
    expect(parseDay("nov 5", today)).toBe("2026-11-05");
    expect(parseDay("nonsense", today)).toBeNull();
  });

  it("finds two months for a comparison", () => {
    const rs = findRanges(normalise("compare october and november"), today, 4);
    expect(rs.map((r) => r.start)).toEqual(["2026-10-01", "2026-11-01"]);
  });

  it("steps back by the same span", () => {
    const month = parseRange("in october", today);
    expect([previousRange(month).start, previousRange(month).end]).toEqual(["2026-09-01", "2026-09-30"]);
    const quarter = parseRange("last 3 months", today);
    expect([previousRange(quarter).start, previousRange(quarter).end]).toEqual(["2026-06-01", "2026-08-31"]);
    const days = parseRange("last 7 days", today);
    expect([previousRange(days).start, previousRange(days).end]).toEqual(["2026-11-28", "2026-12-04"]);
    expect(lastFullMonths(today, 3).map((r) => r.start)).toEqual(["2026-09-01", "2026-10-01", "2026-11-01"]);
  });

  it("strips time phrases before names are matched", () => {
    expect(stripTimePhrases("food spending this financial year").trim()).toBe("food spending");
    expect(stripTimePhrases("rent in october")).not.toMatch(/october/);
  });
});
