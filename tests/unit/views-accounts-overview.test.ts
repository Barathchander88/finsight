import { describe, expect, it } from "vitest";
import { demoWorkspace } from "@/lib/dev/demo-data";
import type { IsoDate } from "@/lib/finance/dates";
import { resolvePeriod } from "@/lib/finance/periods";
import { accountDetail, accountsSummary, adjustmentDelta } from "@/lib/views/accounts";
import { emptyWorkspace, overviewData, overviewExtras } from "@/lib/views/overview";

const today = "2026-12-11" as IsoDate;
const w = demoWorkspace(today);
const rupees = (n: number) => n * 100;

describe("accounts view", () => {
  it("totals money held, card debt and the net of the two", () => {
    const s = accountsSummary(w);
    expect(s.assetsMinor).toBe(rupees(53_800));
    expect(s.cardDebtMinor).toBe(rupees(4_000));
    expect(s.netMinor).toBe(rupees(49_800));
    expect(s.rows.every((r) => r.inTotals)).toBe(true);
  });

  it("leaves archived and other-currency accounts out of totals", () => {
    const changed = {
      ...w,
      accounts: w.accounts.map((a) =>
        a.id === "acc-cash" ? { ...a, isActive: false } : a.id === "acc-secondary" ? { ...a, currency: "USD" } : a,
      ),
    };
    const s = accountsSummary(changed);
    expect(s.archived).toBe(1);
    expect(s.otherCurrency).toBe(1);
    expect(s.assetsMinor).toBeLessThan(rupees(53_800));
  });

  it("splits an account's posted and pending entries, newest first", () => {
    const d = accountDetail(w, "acc-card")!;
    expect(d.row.balance.balanceMinor).toBe(rupees(4_000));
    expect(d.pending.every((t) => t.status === "pending")).toBe(true);
    for (let i = 1; i < d.recent.length; i++) expect(d.recent[i - 1]!.date >= d.recent[i]!.date).toBe(true);
    expect(accountDetail(w, "missing")).toBeNull();
  });

  it("an adjustment is the difference to the bank's figure", () => {
    expect(adjustmentDelta(rupees(41_700), rupees(41_000))).toBe(-rupees(700));
    expect(adjustmentDelta(rupees(100), rupees(100))).toBe(0);
  });
});

describe("overview from the workspace", () => {
  const period = resolvePeriod("this-month", today);

  it("matches the Phase 1 headline figures and fills Remaining budget", () => {
    const data = overviewData(w, period);
    const kpi = Object.fromEntries(data.kpis.map((k) => [k.key, k.value]));
    expect(kpi.income).toBe(rupees(33_000));
    expect(kpi.expenses).toBe(rupees(16_200));
    expect(kpi.netWorth).toBe(rupees(60_300));
    expect(kpi.remainingBudget).toBe(rupees(20_000 - 16_200));
  });

  it("builds charts, alerts and observations that link inside the preview", () => {
    const x = overviewExtras(w, period);
    expect(x.months).toHaveLength(6);
    expect(x.months.at(-1)!.expenses).toBe(rupees(16_200));
    expect(x.spending.totalMinor).toBe(rupees(16_200));
    expect(x.spending.slices[0]!.href.startsWith("/preview/transactions?")).toBe(true);
    expect(x.budgets[0]!.bp).toBeGreaterThanOrEqual(x.budgets.at(-1)!.bp);
    expect(x.recent.length).toBeGreaterThan(0);
    expect(x.investments?.valueMinor).toBe(rupees(10_500));
    expect(x.debts?.outstandingMinor).toBe(rupees(4_000));
    for (const o of x.observations) expect(o.href.startsWith("/preview/")).toBe(true);
  });

  it("an empty workspace has no figures to show", () => {
    const e = emptyWorkspace(w);
    const data = overviewData(e, period);
    expect(data.counts.accounts).toBe(0);
    expect(data.kpis.find((k) => k.key === "remainingBudget")!.value).toBeNull();
    const x = overviewExtras(e, period);
    expect(x.recent).toEqual([]);
    expect(x.investments).toBeNull();
  });
});
