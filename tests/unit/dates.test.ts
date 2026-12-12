import { describe, expect, it } from "vitest";
import {
  addDays,
  addMonths,
  clampedDay,
  daysBetween,
  endOfMonth,
  formatDate,
  isIsoDate,
  relativeDays,
  todayIn,
  toIsoDate,
} from "@/lib/finance/dates";

const d = toIsoDate;

describe("isIsoDate", () => {
  it("accepts real calendar days only", () => {
    expect(isIsoDate("2026-12-11")).toBe(true);
    expect(isIsoDate("2028-02-29")).toBe(true);
    expect(isIsoDate("2026-02-29")).toBe(false);
    expect(isIsoDate("2026-04-31")).toBe(false);
    expect(isIsoDate("2026-13-01")).toBe(false);
    expect(isIsoDate("2026-1-1")).toBe(false);
    expect(isIsoDate("2026-12-11T00:00:00Z")).toBe(false);
    expect(isIsoDate(20261211)).toBe(false);
  });
});

describe("todayIn", () => {
  // 2026-12-10 20:00 UTC is already 11 Dec in India (UTC+5:30) but still 10 Dec in New York.
  const instant = new Date("2026-12-10T20:00:00Z");

  it("resolves the calendar day in the user's timezone", () => {
    expect(todayIn("Asia/Kolkata", instant)).toBe("2026-12-11");
    expect(todayIn("America/New_York", instant)).toBe("2026-12-10");
    expect(todayIn("UTC", instant)).toBe("2026-12-10");
  });
});

describe("arithmetic never shifts dates", () => {
  it("adds days across month and year ends", () => {
    expect(addDays(d("2026-12-31"), 1)).toBe("2027-01-01");
    expect(addDays(d("2027-03-01"), -1)).toBe("2027-02-28");
    expect(addDays(d("2026-12-11"), 14)).toBe("2026-12-25");
  });

  it("clamps month-end when adding months", () => {
    expect(addMonths(d("2026-01-31"), 1)).toBe("2026-02-28");
    expect(addMonths(d("2028-01-31"), 1)).toBe("2028-02-29");
    expect(addMonths(d("2026-12-15"), 3)).toBe("2027-03-15");
  });

  it("counts calendar days", () => {
    expect(daysBetween(d("2026-12-01"), d("2026-12-31"))).toBe(30);
    expect(daysBetween(d("2026-12-31"), d("2026-12-01"))).toBe(-30);
  });

  it("handles month lengths", () => {
    expect(endOfMonth(d("2026-02-10"))).toBe("2026-02-28");
    expect(clampedDay(2026, 4, 31)).toBe("2026-04-30");
    expect(clampedDay(2026, 2, 30)).toBe("2026-02-28");
  });
});

describe("formatting", () => {
  it("formats per the user's preference without timezone conversion", () => {
    const date = d("2026-04-01");
    expect(formatDate(date)).toBe("1 Apr 2026");
    expect(formatDate(date, "DD/MM/YYYY")).toBe("01/04/2026");
    expect(formatDate(date, "MM/DD/YYYY")).toBe("04/01/2026");
    expect(formatDate(date, "YYYY-MM-DD")).toBe("2026-04-01");
  });

  it("describes relative days", () => {
    const today = d("2026-12-11");
    expect(relativeDays(today, today)).toBe("today");
    expect(relativeDays(d("2026-12-12"), today)).toBe("tomorrow");
    expect(relativeDays(d("2026-12-10"), today)).toBe("yesterday");
    expect(relativeDays(d("2026-12-25"), today)).toBe("in 14 days");
    expect(relativeDays(d("2026-12-01"), today)).toBe("10 days ago");
  });
});
