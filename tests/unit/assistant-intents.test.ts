/**
 * Ask FinSight: every intent answered from the sample records (today
 * 11 Dec 2026), with the figures cross-checked against FinSight's own
 * calculators. No network, no AI.
 */
import { describe, expect, it } from "vitest";
import { askFinSight, CAPABILITIES, payoffPlan, starterQuestions } from "@/lib/assistant/engine";
import { assistantContextSchema } from "@/lib/assistant/schema";
import { analystAnswerSchema } from "@/lib/ai/schema";
import { accountBalance, periodTotals } from "@/lib/calculations/ledger";
import { descendantsOf, spendingByCategory, spentIn } from "@/lib/calculations/categories";
import { monthlyInterestMinor } from "@/lib/calculations/debts";
import { demoWorkspace } from "@/lib/dev/demo-data";
import type { IsoDate } from "@/lib/finance/dates";
import { formatMoney } from "@/lib/finance/money";
import { formatRatio } from "@/lib/finance/ratio";
import { debtsView } from "@/lib/views/debts";
import { goalCard } from "@/lib/views/goals";

const today = "2026-12-11" as IsoDate;
const w = demoWorkspace(today);
const entries = w.transactions.filter((t) => !t.deleted);
const money = (minor: number) => formatMoney(minor, w.settings.currency, { locale: w.settings.locale, trimZeroFraction: true });
const dec = { start: "2026-12-01" as IsoDate, end: "2026-12-31" as IsoDate };
const nov = { start: "2026-11-01" as IsoDate, end: "2026-11-30" as IsoDate };
const oct = { start: "2026-10-01" as IsoDate, end: "2026-10-31" as IsoDate };
const catId = (name: string) => w.categories.find((c) => c.name === name)!.id;
const spentOn = (name: string, r: typeof dec) => spentIn(entries, descendantsOf(catId(name), w.categories), r);

function ask(q: string, previous: Parameters<typeof askFinSight>[2] = {}) {
  const a = askFinSight(q, w, previous);
  // Every answer must survive the same schema the browser and history use.
  expect(analystAnswerSchema.safeParse(a).success).toBe(true);
  return a;
}

describe("Ask FinSight intents", () => {
  it("spend: a category this month, matching spentIn", () => {
    const a = ask("How much did I spend on food this month?");
    expect(a.source).toBe("computed");
    expect(a.answer).toContain(money(spentOn("Food", dec)));
    expect(a.answer).toContain("so far");
    expect(a.link?.href).toBe(`/transactions?type=expense&category=${catId("Food")}&from=2026-12-01&to=2026-12-31`);
    expect(a.slip?.length).toBeGreaterThan(0);
    expect(a.context).toMatchObject({ intent: "spend", category: { name: "Food" }, range: { start: "2026-12-01" } });
  });

  it("spend: everything this month, matching periodTotals", () => {
    const a = ask("evlo selavu this month");
    expect(a.answer).toContain(money(periodTotals(entries, dec).expensesMinor));
    expect(a.table?.columns.length).toBeGreaterThan(1);
  });

  it("spend: a typo'd child category in a named month", () => {
    const a = ask("how much on restaurent in October");
    expect(a.answer).toContain(money(spentOn("Restaurant", oct)));
    expect(a.answer).toContain("October 2026");
  });

  it("spend: a payee found in descriptions", () => {
    const a = ask("how much on netflix in october");
    expect(a.answer).toContain("Netflix");
    expect(a.answer).toContain(money(64_900));
    expect(a.link?.href).toContain("q=netflix");
  });

  it("income: received in a month, matching periodTotals", () => {
    const a = ask("How much did I earn in November?");
    expect(a.answer).toContain(money(periodTotals(entries, nov).incomeMinor));
    expect(a.link?.href).toContain("type=income");
  });

  it("savings: rate matching periodTotals", () => {
    const t = periodTotals(entries, dec);
    const a = ask("What's my savings rate this month?");
    expect(a.answer).toContain(formatRatio(t.savingsRate, 1)!);
    expect(a.figuresUsed.find((f) => f.label === "Saved")?.value).toBe(money(t.netSavingsMinor));
  });

  it("compare: two named months for one category", () => {
    const a = ask("compare october and november food");
    expect(a.answer).toContain(money(spentOn("Food", oct)));
    expect(a.answer).toContain(money(spentOn("Food", nov)));
  });

  it("compare: this month with last month by default", () => {
    const a = ask("Compare this month with last month");
    expect(a.answer).toContain(money(periodTotals(entries, dec).expensesMinor));
    expect(a.answer).toContain(money(periodTotals(entries, nov).expensesMinor));
  });

  it("trend: month by month with a chart", () => {
    const a = ask("Is my food spending going up?");
    expect(a.chart?.points.length).toBeGreaterThanOrEqual(3);
    const nov26 = a.chart!.points.at(-1)!;
    expect(nov26.minor).toBe(spentOn("Food", nov));
    expect(a.answer).toMatch(/going (up|down)|steady|flat/);
  });

  it("top: biggest category, matching spendingByCategory", () => {
    const top = spendingByCategory(entries, w.categories, dec).rows[0]!;
    const a = ask("What is my biggest spending category?");
    expect(a.answer).toContain(top.name);
    expect(a.answer).toContain(money(top.spentMinor));
  });

  it("top: payees when asked about shops", () => {
    const a = ask("top merchants last month");
    expect(a.table?.columns[0]).toBe("Payee");
    expect(a.table?.rows[0]?.[0]).toBe("Rent · Flat 4B");
  });

  it("unusual: says plainly when nothing stands out", () => {
    const a = ask("anything unusual in october");
    expect(a.answer).toMatch(/Nothing stands out|stand out/);
  });

  it("unusual: flags a category far above its usual month", () => {
    const spike = {
      ...w,
      transactions: [
        ...w.transactions,
        {
          ...w.transactions.find((t) => t.categoryId === catId("Restaurant"))!,
          id: "spike",
          date: "2026-12-09" as IsoDate,
          amountMinor: 2_000_000,
        },
      ],
    };
    const a = askFinSight("anything unusual this month?", spike);
    expect(a.answer).toMatch(/Restaurant|Food/);
    expect(a.table?.rows.length).toBeGreaterThan(0);
  });

  it("find: newest matches with count, total and amount filter", () => {
    const a = ask("Show my expenses over ₹5,000 in the last 3 months");
    expect(a.answer).toMatch(/^3 expenses/);
    expect(a.answer).toContain(money(2_010_000));
    expect(a.table?.rows.every((r) => r[3] === money(670_000))).toBe(true);
  });

  it("budgets, bills, pay, cash, outlook, goals, debts and investments reuse the computed answers", () => {
    for (const [q, href] of [
      ["How am I doing on my budgets?", "/budgets"],
      ["What bills are coming up?", "/recurring"],
      ["When is my next salary due?", "/income"],
      ["How much cash do I have?", "/accounts"],
      ["What will my balance be in 30 days?", "/forecast"],
      ["How are my goals going?", "/goals"],
      ["How much do I owe?", "/debts"],
      ["How are my investments doing?", "/investments"],
    ] as const) {
      const a = ask(q);
      expect(a.matched, q).toBe(true);
      expect(a.link?.href, q).toBe(href);
    }
  });

  it("cash: one account's balance, matching accountBalance", () => {
    const acc = w.accounts.find((x) => x.name === "Primary Bank")!;
    const a = ask("balance in primary bank");
    expect(a.answer).toContain(money(accountBalance(acc, entries, today).balanceMinor));
    // "cash" alone means all cash; the account's full name means that account.
    expect(ask("How much cash do I have?").link?.href).toBe("/accounts");
    expect(ask("cash wallet balance").link?.href).toBe("/accounts/acc-cash");
  });

  it("subscriptions: monthly total of recorded and detected subscriptions", () => {
    const a = ask("How much do my subscriptions cost?");
    expect(a.answer).toMatch(/a month/);
    expect(a.table?.rows.some((r) => r[0] === "Netflix")).toBe(true);
  });

  it("goal-when: at the recent pace, matching goalCard", () => {
    const goal = w.goals.find((g) => g.name === "New laptop")!;
    const card = goalCard(goal, w.contributions, today);
    const a = ask("When will I reach new laptp?");
    expect(a.answer).toContain("New laptop");
    expect(a.answer).toContain(money(card.progress.remainingMinor));
  });

  it("goal-when: at a monthly amount from the question", () => {
    const a = ask("When will I reach New laptop if I save 10k a month?");
    expect(a.answer).toContain(money(1_000_000));
    expect(a.answer).toMatch(/2027/);
  });

  it("debt-payoff: month by month with interest", () => {
    const row = debtsView(w).summary.rows.find((r) => r.name === "Credit Card")!;
    const plan = payoffPlan(row.outstandingMinor, row.interestRateBp ?? 0, 200_000);
    const a = ask("When will my credit card be cleared if I pay ₹2,000 a month?");
    expect(a.answer).toContain(`${plan.months} months`);
    expect(a.answer).toContain(money(plan.totalInterestMinor));
  });

  it("debt-payoff: explains when the payment never beats the interest", () => {
    const row = debtsView(w).summary.rows.find((r) => r.name === "Credit Card")!;
    const a = ask("When will Credit Card be cleared if I pay ₹100 a month?");
    expect(a.answer).toMatch(/never be cleared/);
    expect(a.answer).toContain(money(monthlyInterestMinor(row.outstandingMinor, row.interestRateBp ?? 0)));
  });

  it("what-if: cutting a category by a percent", () => {
    const a = ask("What if I cut food by 20%?");
    expect(a.answer).toMatch(/save/);
    expect(a.answer).toMatch(/savings rate/);
  });

  it("afford: uses the forecast", () => {
    const a = ask("Can I afford ₹15,000?");
    expect(a.answer).toContain(money(1_500_000));
    expect(a.link?.href).toBe("/forecast");
  });

  it("help: lists what it can answer", () => {
    const a = ask("What can you do?");
    expect(a.table?.rows.length).toBe(Math.min(CAPABILITIES.length, 12));
  });
});

describe("follow-ups", () => {
  it("keeps the category and changes the period", () => {
    const first = ask("How much did I spend on food this month?");
    const next = ask("and last month?", { previous: first.context });
    expect(next.answer).toContain(money(spentOn("Food", nov)));
    expect(next.answer).toContain("November 2026");
  });

  it("keeps the period and changes the category", () => {
    const first = ask("How much did I spend on food in October?");
    const next = ask("what about swiggy?", { previous: first.context });
    expect(next.answer).toContain("Ordering food");
    expect(next.answer).toContain("October 2026");
  });

  it("validates the context the browser sends back", () => {
    expect(assistantContextSchema.safeParse({ intent: "spend" }).success).toBe(true);
    expect(assistantContextSchema.safeParse({ intent: "drop tables" }).success).toBe(false);
    expect(
      assistantContextSchema.safeParse({ intent: "spend", range: { start: "yesterday", end: "x", label: "", wholeMonth: true } }).success,
    ).toBe(false);
  });
});

describe("payoff plan", () => {
  it("clears a zero-interest balance in whole payments", () => {
    expect(payoffPlan(1_000_000, 0, 250_000)).toEqual({ months: 4, totalInterestMinor: 0, lastPaymentMinor: 250_000 });
  });

  it("adds interest each month before the payment", () => {
    const p = payoffPlan(100_000, 1200, 50_000);
    // 1% a month on ₹1,000 paying ₹500: interest ₹10 → ₹5.10 → ₹0.15; last payment ₹15.25.
    expect(p).toEqual({ months: 3, totalInterestMinor: 1000 + 510 + 15, lastPaymentMinor: 1525 });
  });

  it("never ends when the payment doesn't beat the interest", () => {
    expect(payoffPlan(1_000_000, 2400, 20_000).months).toBeNull();
    expect(payoffPlan(1_000_000, 2400, 10).months).toBeNull();
  });
});

describe("not understood", () => {
  it("says what it caught and suggests questions from the user's data", () => {
    const a = ask("tell me a joke about penguins");
    expect(a.matched).toBe(false);
    expect(a.context).toBeUndefined();
    expect(a.followUps.length).toBe(3);
    expect(a.answer).not.toMatch(/₹\d/);
  });

  it("starter questions name the user's own categories, goals and debts", () => {
    const s = starterQuestions(w);
    expect(s.length).toBeGreaterThanOrEqual(6);
    expect(s.some((q) => q.includes("Credit Card"))).toBe(true);
    expect(s.every((q) => ask(q).matched)).toBe(true);
  });
});
