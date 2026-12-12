import { describe, expect, it } from "vitest";
import { toIsoDate } from "@/lib/finance/dates";
import {
  describeSchedule,
  nextOccurrences,
  occurrencesInRange,
  payrollSchedule,
  recurrenceSchedule,
  scheduleConfigSchema,
} from "@/lib/finance/schedules";

const d = toIsoDate;
const month = (y: number, m: number) => ({
  start: d(`${y}-${String(m).padStart(2, "0")}-01`),
  end: d(`${y}-${String(m).padStart(2, "0")}-${new Date(Date.UTC(y, m, 0)).getUTCDate()}`),
});

describe("payroll schedules", () => {
  it("a fortnightly salary lands three times in some months", () => {
    const schedule = payrollSchedule("fortnightly", d("2026-12-04"));
    expect(occurrencesInRange(schedule, month(2026, 12))).toEqual(["2026-12-04", "2026-12-18"]);
    expect(occurrencesInRange(schedule, month(2027, 1))).toEqual(["2027-01-01", "2027-01-15", "2027-01-29"]);
  });

  it("every 10 days projects backwards and forwards from the anchor", () => {
    const schedule = payrollSchedule("every_10_days", d("2026-12-15"));
    expect(occurrencesInRange(schedule, month(2026, 12))).toEqual(["2026-12-05", "2026-12-15", "2026-12-25"]);
  });

  it("weekly pay", () => {
    const schedule = payrollSchedule("weekly", d("2026-12-04"));
    expect(occurrencesInRange(schedule, month(2026, 12))).toHaveLength(4);
    expect(occurrencesInRange(schedule, month(2027, 1))).toHaveLength(5);
  });

  it("monthly on the 31st falls back to the month's last day", () => {
    const schedule = payrollSchedule("monthly", d("2026-12-31"), { dayOfMonth: 31 });
    expect(nextOccurrences(schedule, d("2027-01-01"), 4)).toEqual(["2027-01-31", "2027-02-28", "2027-03-31", "2027-04-30"]);
  });

  it("monthly defaults to the anchor's day", () => {
    const schedule = payrollSchedule("monthly", d("2026-12-01"));
    expect(nextOccurrences(schedule, d("2026-12-02"), 2)).toEqual(["2027-01-01", "2027-02-01"]);
  });

  it("twice monthly uses both configured days and clamps", () => {
    const schedule = payrollSchedule("twice_monthly", null, { payDays: [30, 15] });
    expect(occurrencesInRange(schedule, month(2027, 2))).toEqual(["2027-02-15", "2027-02-28"]);
    expect(occurrencesInRange(schedule, month(2026, 12))).toEqual(["2026-12-15", "2026-12-30"]);
  });

  it("twice monthly never double-counts when both days clamp to the same date", () => {
    const schedule = payrollSchedule("twice_monthly", null, { payDays: [30, 31] });
    expect(occurrencesInRange(schedule, month(2027, 2))).toEqual(["2027-02-28"]);
  });

  it("custom intervals in days, weeks and months", () => {
    expect(
      occurrencesInRange(payrollSchedule("custom", d("2026-12-01"), { interval: { unit: "day", count: 20 } }), month(2026, 12)),
    ).toEqual(["2026-12-01", "2026-12-21"]);
    expect(
      occurrencesInRange(payrollSchedule("custom", d("2026-12-01"), { interval: { unit: "week", count: 3 } }), month(2026, 12)),
    ).toEqual(["2026-12-01", "2026-12-22"]);
    expect(
      nextOccurrences(payrollSchedule("custom", d("2026-11-30"), { interval: { unit: "month", count: 2 } }), d("2026-12-01"), 2),
    ).toEqual(["2027-01-30", "2027-03-30"]);
  });

  it("irregular income is never projected", () => {
    const schedule = payrollSchedule("irregular", null);
    expect(occurrencesInRange(schedule, month(2026, 12))).toEqual([]);
    expect(nextOccurrences(schedule, d("2026-12-01"), 3)).toEqual([]);
  });

  it("requires the configuration each frequency needs", () => {
    expect(() => payrollSchedule("monthly", null)).toThrow(/next expected date/);
    expect(() => payrollSchedule("custom", d("2026-12-01"))).toThrow(/interval/);
  });
});

describe("recurrence schedules", () => {
  it("quarterly and annual commitments", () => {
    expect(nextOccurrences(recurrenceSchedule("quarterly", d("2026-12-31")), d("2026-12-01"), 3)).toEqual([
      "2026-12-31",
      "2027-03-31",
      "2027-06-30",
    ]);
    expect(nextOccurrences(recurrenceSchedule("annually", d("2028-02-29")), d("2028-01-01"), 2)).toEqual(["2028-02-29", "2029-02-28"]);
  });

  it("respects end dates and start bounds", () => {
    const schedule = recurrenceSchedule("monthly", d("2026-12-05"));
    expect(
      occurrencesInRange(
        schedule,
        { start: d("2026-12-01"), end: d("2027-12-31") },
        { notBefore: d("2026-12-05"), notAfter: d("2027-02-28") },
      ),
    ).toEqual(["2026-12-05", "2027-01-05", "2027-02-05"]);
  });

  it("daily commitments", () => {
    expect(occurrencesInRange(recurrenceSchedule("daily", d("2026-12-01")), { start: d("2026-12-01"), end: d("2026-12-07") })).toHaveLength(
      7,
    );
  });
});

describe("describeSchedule", () => {
  it("speaks plainly", () => {
    expect(describeSchedule(payrollSchedule("fortnightly", d("2026-12-04")))).toBe("Every 2 weeks");
    expect(describeSchedule(payrollSchedule("every_10_days", d("2026-12-04")))).toBe("Every 10 days");
    expect(describeSchedule(payrollSchedule("monthly", d("2026-12-01")))).toBe("Monthly on the 1st");
    expect(describeSchedule(payrollSchedule("monthly", d("2026-12-31")))).toBe("Monthly on the 31st (or the month's last day)");
    expect(describeSchedule(payrollSchedule("twice_monthly", null, { payDays: [1, 15] }))).toBe("On the 1st and 15th of every month");
    expect(describeSchedule(recurrenceSchedule("quarterly", d("2026-12-22")))).toBe("Every quarter on the 22nd");
    expect(describeSchedule(payrollSchedule("irregular", null))).toBe("No fixed schedule");
  });
});

describe("scheduleConfigSchema", () => {
  it("accepts known keys and rejects unknown ones", () => {
    expect(scheduleConfigSchema.safeParse({ payDays: [1, 15] }).success).toBe(true);
    expect(scheduleConfigSchema.safeParse({ interval: { unit: "week", count: 2 } }).success).toBe(true);
    expect(scheduleConfigSchema.safeParse({ payDays: [0, 15] }).success).toBe(false);
    expect(scheduleConfigSchema.safeParse({ cron: "* * *" }).success).toBe(false);
  });
});
