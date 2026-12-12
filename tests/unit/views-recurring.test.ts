/** Bills & recurring view model on the sample data, 11 Dec 2026. */
import { describe, expect, it } from "vitest";
import type { RecurringRule } from "@/lib/data/rows";
import { demoWorkspace } from "@/lib/dev/demo-data";
import type { IsoDate } from "@/lib/finance/dates";
import { commitmentEditSchema, recurringPaymentSchema } from "@/lib/validation/recurring";
import { duePayments, monthlyEquivalentMinor, recurringView } from "@/lib/views/recurring";

const rupees = (n: number) => n * 100;
const today = "2026-12-11" as IsoDate;
const w = demoWorkspace(today);
const base = w.rules.find((r) => r.id === "rule-rent")!;
const rule = (o: Partial<RecurringRule>): RecurringRule => ({ ...base, ...o });

describe("monthlyEquivalentMinor", () => {
  it("converts each frequency to a monthly amount", () => {
    expect(monthlyEquivalentMinor(rule({ frequency: "monthly", amountMinor: rupees(6_700) }))).toBe(rupees(6_700));
    expect(monthlyEquivalentMinor(rule({ frequency: "quarterly", amountMinor: rupees(3_000) }))).toBe(rupees(1_000));
    expect(monthlyEquivalentMinor(rule({ frequency: "annually", amountMinor: rupees(12_000) }))).toBe(rupees(1_000));
    // 7 days: 1,200 × 365 ÷ 84 = 5,214.29
    expect(monthlyEquivalentMinor(rule({ frequency: "weekly", amountMinor: rupees(1_200) }))).toBe(521_429);
  });
});

describe("recurringView", () => {
  const v = recurringView(w);

  it("adds active commitments per month and leaves paused ones out", () => {
    expect(v.monthlyLines.map((l) => l.label).sort()).toEqual([
      "Electricity & internet",
      "Family support",
      "Rent",
      "Streaming subscription",
    ]);
    expect(v.monthlyTotalMinor).toBe(rupees(6_700 + 3_000 + 1_000 + 199));
  });

  it("splits this month into paid and still due", () => {
    expect(v.paidThisMonthMinor).toBe(rupees(6_700 + 3_000 + 1_000));
    expect(v.leftThisMonthMinor).toBe(rupees(199 + 1_000));
  });

  it("lists due dates soonest first, with only each rule's earliest date actionable", () => {
    // The subscription reminds 2 days ahead, so 3 days out it is still just scheduled.
    expect(v.due[0]).toMatchObject({ date: "2026-12-14", status: "scheduled", daysUntil: 3, actionable: true });
    expect(recurringView({ ...w, settings: { ...w.settings, today: "2026-12-12" as IsoDate } }).due[0]).toMatchObject({
      status: "due-soon",
      daysUntil: 2,
    });
    const ott = v.due.filter((d) => d.rule.id === "rule-ott");
    expect(ott.map((d) => d.actionable)).toEqual([true, false]);
    expect(v.overdue).toHaveLength(0);
    expect(v.due.some((d) => d.rule.status !== "active")).toBe(false);
  });

  it("marks a missed payment overdue and skips settled dates", () => {
    const missed = { ...w, rules: w.rules.map((r) => (r.id === "rule-rent" ? { ...r, nextDueDate: "2026-12-05" as IsoDate } : r)) };
    const due = duePayments(missed.rules, missed.occurrences, today);
    // 5 Dec was confirmed in the sample, so the overdue list skips it…
    expect(due.find((d) => d.rule.id === "rule-rent")!.date).toBe("2027-01-05");
    // …but without that confirmation it is overdue by 6 days.
    const unpaid = duePayments(
      missed.rules,
      missed.occurrences.filter((o) => !(o.ruleId === "rule-rent" && o.date === "2026-12-05")),
      today,
    );
    expect(unpaid.find((d) => d.rule.id === "rule-rent")).toMatchObject({
      date: "2026-12-05",
      status: "overdue",
      daysUntil: -6,
      actionable: true,
    });
  });

  it("keeps a history of settled payments with the amount actually paid", () => {
    expect(v.history[0]).toMatchObject({ title: "Family support", paidMinor: rupees(3_000) });
    expect(v.rules.at(-1)!.rule.status).toBe("paused");
  });
});

describe("recurring schemas", () => {
  it("parses a payment and refuses a missing account", () => {
    const ok = recurringPaymentSchema.safeParse({
      ruleId: "r",
      scheduledDate: "2026-12-14",
      amount: "199",
      paidDate: "2026-12-11",
      accountId: "acc-card",
    });
    expect(ok.success && ok.data.amount).toBe(rupees(199));
    expect(
      recurringPaymentSchema.safeParse({
        ruleId: "r",
        scheduledDate: "2026-12-14",
        amount: "199",
        paidDate: "2026-12-11",
        accountId: "none",
      }).success,
    ).toBe(false);
  });

  it("edits a commitment without changing its type, with extras", () => {
    const parsed = commitmentEditSchema.safeParse({
      title: "Rent",
      kind: "rent",
      amount: "7,000",
      frequency: "monthly",
      nextDueDate: "2027-01-05",
      endDate: "",
      categoryId: "none",
      accountId: "11111111-1111-4111-8111-111111111111",
      reminderDays: "5",
    });
    expect(parsed.success).toBe(true);
    if (!parsed.success) return;
    expect(parsed.data).not.toHaveProperty("transaction_type");
    expect(parsed.data).toMatchObject({ amount_minor: rupees(7_000), category_id: null, reminder_days_before: 5 });
    expect(
      commitmentEditSchema.safeParse({
        title: "",
        kind: "rent",
        amount: "1",
        frequency: "monthly",
        nextDueDate: "2027-01-05",
        reminderDays: "45",
      }).success,
    ).toBe(false);
  });
});
