/** Income module view model on the sample data, 11 Dec 2026. */
import { describe, expect, it } from "vitest";
import { demoWorkspace } from "@/lib/dev/demo-data";
import type { IsoDate } from "@/lib/finance/dates";
import { incomeView, recordInputs, scheduleText } from "@/lib/views/income";
import { incomeReceiptSchema, incomeStatusSchema } from "@/lib/validation/income-ops";

const rupees = (n: number) => n * 100;
const today = "2026-12-11" as IsoDate;
const w = demoWorkspace(today);

describe("incomeView", () => {
  const v = incomeView(w);

  it("separates income received this month from what was expected", () => {
    expect(v.thisMonth.expectedMinor).toBe(rupees(28_000));
    expect(v.thisMonth.receivedFromScheduledMinor).toBe(rupees(28_000));
    expect(v.thisMonth.receivedMinor).toBe(rupees(33_000));
    expect(v.otherIncomeThisMonthMinor).toBe(rupees(5_000));
    expect(v.thisMonth.outstandingMinor).toBe(0);
  });

  it("lists the next salary as expected, not received", () => {
    expect(v.expected).toHaveLength(1);
    expect(v.expected[0]).toMatchObject({
      sourceName: "Acme Technologies",
      date: "2027-01-01",
      status: "expected",
      outstandingMinor: rupees(28_000),
    });
    expect(v.needsAttention).toBe(0);
  });

  it("averages complete months only and finds the pay rise", () => {
    expect(v.analytics.averageMonthlyMinor).toBe(rupees(28_750));
    const salary = v.sources.find((s) => s.source.id === "inc-salary")!;
    expect(salary.changes).toEqual([expect.objectContaining({ fromMinor: rupees(26_000), toMinor: rupees(28_000) })]);
    expect(salary.lastReceived).toEqual({ date: "2026-12-01", amountMinor: rupees(28_000) });
    expect(salary.receivedThisMonthMinor).toBe(rupees(28_000));
    expect(salary.schedule).toBe("Monthly on the 1st");
  });

  it("starts the chart at the first month with income and ends this month", () => {
    expect(v.series.at(-1)!.month).toBe("2026-12-01");
    expect(v.series[0]!.incomeMinor).toBeGreaterThan(0);
    expect(v.series.length).toBeGreaterThanOrEqual(6);
  });

  it("lists recent income newest first", () => {
    const dates = v.recent.map((t) => t.date);
    expect([...dates].sort().reverse()).toEqual(dates);
    expect(v.recent.every((t) => t.type === "income" && t.status === "posted")).toBe(true);
  });

  it("flags late pay, then shows it as delayed or partly received", () => {
    const late = {
      ...w,
      incomeSources: w.incomeSources.map((s) => (s.id === "inc-salary" ? { ...s, nextExpectedDate: "2026-12-01" as IsoDate } : s)),
      incomeRecords: w.incomeRecords.filter((r) => r.expectedDate !== "2026-12-01"),
    };
    const first = incomeView(late).expected[0]!;
    expect(first).toMatchObject({ date: "2026-12-01", status: "awaiting", daysLate: 10 });
    expect(incomeView(late).needsAttention).toBe(1);

    const record = {
      id: "r",
      sourceId: "inc-salary",
      expectedDate: "2026-12-01" as IsoDate,
      expectedMinor: rupees(28_000),
      receivedDate: null,
      note: null,
    };
    const delayed = incomeView({
      ...late,
      incomeRecords: [...late.incomeRecords, { ...record, status: "delayed" as const, receivedMinor: 0 }],
    });
    expect(delayed.expected[0]).toMatchObject({ status: "delayed" });
    const partial = incomeView({
      ...late,
      incomeRecords: [...late.incomeRecords, { ...record, status: "partially_received" as const, receivedMinor: rupees(20_000) }],
    });
    expect(partial.expected[0]).toMatchObject({ status: "partial", outstandingMinor: rupees(8_000) });
    expect(recordInputs(w.incomeRecords).every((r) => r.status === "received")).toBe(true);
  });

  it("describes an irregular source without a schedule", () => {
    expect(scheduleText(w.incomeSources.find((s) => s.frequency === "irregular")!)).toBe("No fixed schedule");
  });
});

describe("income operation schemas", () => {
  it("parses a receipt to paise and refuses zero", () => {
    const ok = incomeReceiptSchema.safeParse({
      sourceId: "inc-salary",
      expectedDate: "2027-01-01",
      amount: "28,000",
      receivedDate: "2026-12-31",
      accountId: "acc-primary",
    });
    expect(ok.success && ok.data.amount).toBe(rupees(28_000));
    expect(incomeReceiptSchema.safeParse({ sourceId: "x", amount: "0", receivedDate: "2026-12-31", accountId: "a" }).success).toBe(false);
    expect(incomeReceiptSchema.safeParse({ sourceId: "x", amount: "10", receivedDate: "2026-12-31", accountId: "none" }).success).toBe(
      false,
    );
  });

  it("only allows delayed or cancelled as a manual status", () => {
    expect(incomeStatusSchema.safeParse({ sourceId: "x", expectedDate: "2027-01-01", status: "delayed" }).success).toBe(true);
    expect(incomeStatusSchema.safeParse({ sourceId: "x", expectedDate: "2027-01-01", status: "received" }).success).toBe(false);
  });
});
