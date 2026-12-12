/**
 * Phase 2–5 calculation engine, checked against the PRD §32 sample data on a
 * fixed day (11 Dec 2026) and against small hand-built cases.
 */
import { describe, expect, it } from "vitest";
import { nextIncomeDate, nextRuleDate } from "@/lib/calculations/advance";
import { budgetStatus, budgetWindow, type BudgetInput } from "@/lib/calculations/budgets";
import { cashFlowStatement, cashNow, monthlySeries } from "@/lib/calculations/cash-flow";
import { descendantsOf, rootOf, spendingByCategory } from "@/lib/calculations/categories";
import { debtSummary, monthlyInterestMinor } from "@/lib/calculations/debts";
import { emergencyCoverage, forecast, spendingBaseline } from "@/lib/calculations/forecast";
import { expectedPayments, expectedVsReceived, incomeAnalytics, payHistory } from "@/lib/calculations/income";
import { portfolio } from "@/lib/calculations/investments";
import { accountBalance } from "@/lib/calculations/ledger";
import { demoCategoryId as cat, demoWorkspace } from "@/lib/dev/demo-data";
import type { IsoDate } from "@/lib/finance/dates";
import { resolvePeriod } from "@/lib/finance/periods";
import { observations } from "@/lib/insights/observations";
import { generateNotifications } from "@/lib/notifications/generate";
import { buildReport, REPORT_TYPES, reportToCsvRows } from "@/lib/reports/build";
import { parseTransactionFilters, queryTransactions } from "@/lib/transactions/query";

const rupees = (n: number) => n * 100;
const today = "2026-12-11" as IsoDate;
const w = demoWorkspace(today);
const december = { start: "2026-12-01" as IsoDate, end: "2026-12-31" as IsoDate };
const november = { start: "2026-11-01" as IsoDate, end: "2026-11-30" as IsoDate };

describe("categories", () => {
  it("rolls sub-categories up to their parent and adds up to total spending", () => {
    const b = spendingByCategory(w.transactions, w.categories, december);
    expect(b.totalMinor).toBe(rupees(16_200));
    const byName = Object.fromEntries(b.rows.map((r) => [r.name, r.spentMinor]));
    expect(byName).toEqual({
      Housing: rupees(7_700),
      Food: rupees(4_000),
      Family: rupees(3_000),
      Transportation: rupees(1_500),
    });
    const food = b.rows.find((r) => r.name === "Food")!;
    expect(food.children.map((c) => [c.name, c.spentMinor])).toEqual([
      ["Groceries", rupees(2_400)],
      ["Restaurant", rupees(1_600)],
    ]);
    expect(food.share).toEqual({ available: true, basisPoints: 2469 });
  });

  it("refunds reduce the category they belong to", () => {
    const sept = { start: "2026-09-01" as IsoDate, end: "2026-09-30" as IsoDate };
    const lifestyle = spendingByCategory(w.transactions, w.categories, sept).rows.find((r) => r.name === "Lifestyle")!;
    // Festival shopping 4,500 + subscription 199 + Netflix 649 − refund 1,200.
    expect(lifestyle.spentMinor).toBe(rupees(4_148));
  });

  it("finds roots and descendants", () => {
    const byId = new Map(w.categories.map((c) => [c.id, c]));
    expect(rootOf(cat("food", "groceries"), byId)).toBe(cat("food"));
    expect([...descendantsOf(cat("food"), w.categories)].sort()).toEqual(
      [cat("food"), cat("food", "groceries"), cat("food", "ordering"), cat("food", "restaurant")].sort(),
    );
  });
});

describe("budgets", () => {
  const status = (id: string) =>
    budgetStatus(
      w.budgets.find((b) => b.id === id)!,
      w.transactions,
      w.categories,
      today,
    );

  it("utilisation = eligible spending ÷ budget, with alert levels", () => {
    const food = status("bud-food");
    expect(food.window).toEqual(december);
    expect(food.spentMinor).toBe(rupees(4_000));
    expect(food.utilisation).toEqual({ available: true, basisPoints: 8000 });
    expect(food.levelReached).toBe(75);
    expect(food.thresholdReached).toBe(true);
    expect(food.health).toBe("watch");
    expect(food.remainingMinor).toBe(rupees(1_000));
    expect(food.daysLeft).toBe(21);
    expect(food.dailyAllowanceMinor).toBe(Math.floor(rupees(1_000) / 21));
  });

  it("rollover adds only last period's unspent amount", () => {
    const t = status("bud-transport");
    // November: 1,200 of 2,000 spent → 800 carried.
    expect(t.carriedMinor).toBe(rupees(800));
    expect(t.availableMinor).toBe(rupees(2_800));
    expect(t.spentMinor).toBe(rupees(1_500));
    expect(t.levelReached).toBe(50);
    expect(t.health).toBe("on-track");
  });

  it("an overall budget covers every category; pending entries never count", () => {
    const all = status("bud-all");
    expect(all.spentMinor).toBe(rupees(16_200));
    expect(status("bud-lifestyle").spentMinor).toBe(0);
  });

  it("works out weekly, quarterly, mid-month and custom windows", () => {
    const base: BudgetInput = {
      id: "b",
      name: "b",
      categoryId: null,
      amountMinor: 100,
      period: "weekly",
      startDate: "2026-12-01" as IsoDate,
      endDate: null,
      rollover: false,
      alertThresholdPercent: 75,
    };
    expect(budgetWindow(base, today)).toEqual({ start: "2026-12-08", end: "2026-12-14" });
    expect(budgetWindow({ ...base, period: "quarterly", startDate: "2026-04-01" as IsoDate }, today)).toEqual({
      start: "2026-10-01",
      end: "2026-12-31",
    });
    expect(budgetWindow({ ...base, period: "monthly", startDate: "2026-01-25" as IsoDate }, today)).toEqual({
      start: "2026-11-25",
      end: "2026-12-24",
    });
    expect(
      budgetWindow({ ...base, period: "custom", startDate: "2026-12-01" as IsoDate, endDate: "2026-12-20" as IsoDate }, today),
    ).toEqual({ start: "2026-12-01", end: "2026-12-20" });
    expect(budgetWindow(base, "2026-11-01" as IsoDate)).toBeNull();
  });

  it("an over-spent budget is 'over' and its bar stops at 100%", () => {
    const tight: BudgetInput = {
      id: "t",
      name: "Tight",
      categoryId: cat("housing"),
      amountMinor: rupees(1_000),
      period: "monthly",
      startDate: "2026-04-01" as IsoDate,
      endDate: null,
      rollover: false,
      alertThresholdPercent: 75,
    };
    const s = budgetStatus(tight, w.transactions, w.categories, today);
    expect(s.health).toBe("over");
    expect(s.barBp).toBe(10_000);
    expect(s.levelReached).toBe(100);
    expect(s.remainingMinor).toBe(rupees(-6_700));
    expect(s.dailyAllowanceMinor).toBeNull();
  });
});

describe("cash flow", () => {
  it("closing = opening + inflows − outflows, and equals today's cash", () => {
    const cf = cashFlowStatement(w.accounts, w.transactions, december, "INR");
    expect(cf.openingMinor).toBe(rupees(38_000));
    expect(cf.inflows.incomeMinor).toBe(rupees(33_000));
    expect(cf.outflows.expensesMinor).toBe(rupees(12_200));
    expect(cf.outflows.transfersOutMinor).toBe(rupees(5_000));
    expect(cf.closingMinor).toBe(rupees(53_800));
    expect(cf.closingMinor).toBe(cashNow(w.accounts, w.transactions, "INR"));
  });

  it("transfers between two cash accounts cancel out", () => {
    const accounts = w.accounts;
    const extra = [
      ...w.transactions,
      {
        ...w.transactions[0]!,
        id: "x1",
        type: "transfer" as const,
        accountId: "acc-primary",
        accountDeltaMinor: -rupees(1_000),
        amountMinor: rupees(1_000),
        date: "2026-12-10" as IsoDate,
        transferGroupId: "g-x",
        categoryId: null,
      },
      {
        ...w.transactions[0]!,
        id: "x2",
        type: "transfer" as const,
        accountId: "acc-cash",
        accountDeltaMinor: rupees(1_000),
        amountMinor: rupees(1_000),
        date: "2026-12-10" as IsoDate,
        transferGroupId: "g-x",
        categoryId: null,
      },
    ];
    const cf = cashFlowStatement(accounts, extra, december, "INR");
    expect(cf.internalTransfersMinor).toBe(rupees(1_000));
    expect(cf.closingMinor).toBe(rupees(53_800));
  });

  it("monthly series reports income, spending and a running total", () => {
    const s = monthlySeries(w.transactions, today, 6);
    expect(s.map((m) => m.label)).toEqual(["Jul", "Aug", "Sep", "Oct", "Nov", "Dec"]);
    expect(s.at(-1)!.incomeMinor).toBe(rupees(33_000));
    expect(s.at(-1)!.expensesMinor).toBe(rupees(16_200));
    expect(s.at(-2)!.expensesMinor).toBe(rupees(15_600));
    expect(s.at(-1)!.cumulativeNetMinor).toBe(s.reduce((a, m) => a + m.netMinor, 0));
  });
});

describe("investments and debts", () => {
  it("simple return over valued holdings, allocation by type", () => {
    const p = portfolio(w.holdings, today);
    expect(p.investedMinor).toBe(rupees(10_000));
    expect(p.valueMinor).toBe(rupees(10_500));
    expect(p.gainMinor).toBe(rupees(500));
    expect(p.simpleReturn).toEqual({ available: true, basisPoints: 500 });
    expect(p.allocation).toEqual([
      { assetType: "mutual_fund", valueMinor: rupees(10_500), share: { available: true, basisPoints: 10_000 }, count: 2 },
    ]);
  });

  it("an unvalued holding counts at cost and is left out of the return", () => {
    const p = portfolio(
      [
        ...w.holdings,
        { id: "h3", name: "Gold coin", assetType: "gold", investedMinor: rupees(5_000), currentValueMinor: null, valuationDate: null },
      ],
      today,
    );
    expect(p.valueMinor).toBe(rupees(15_500));
    expect(p.simpleReturn).toEqual({ available: true, basisPoints: 500 });
    expect(p.unvaluedCount).toBe(1);
  });

  it("a card-linked debt follows the card's ledger balance", () => {
    const balances = new Map(
      w.accounts.filter((a) => a.nature === "liability").map((a) => [a.id, accountBalance(a, w.transactions).balanceMinor]),
    );
    const d = debtSummary(w.liabilities, [], balances, today);
    expect(d.outstandingMinor).toBe(rupees(4_000));
    expect(d.rows[0]!.outstandingSource).toBe("card-ledger");
    expect(d.monthlyObligationMinor).toBe(rupees(250));
  });

  it("repayment progress and paid-to-date split", () => {
    const loan = {
      id: "l",
      name: "Loan",
      type: "personal_loan",
      outstandingMinor: rupees(75_000),
      linkedAccountId: null,
      originalPrincipalMinor: rupees(100_000),
      interestRateBp: 1200,
      monthlyPaymentMinor: rupees(5_000),
      minimumDueMinor: null,
      nextDueDate: "2026-12-15" as IsoDate,
      expectedClosureDate: null,
    };
    const d = debtSummary(
      [loan],
      [{ liabilityId: "l", date: "2026-11-15" as IsoDate, principalMinor: rupees(4_000), interestMinor: rupees(1_000), feesMinor: 0 }],
      new Map(),
      today,
    );
    expect(d.rows[0]!.progress).toEqual({ available: true, basisPoints: 2500 });
    expect(d.rows[0]!.daysUntilDue).toBe(4);
    expect(d.chargesPaidMinor).toBe(rupees(1_000));
    expect(d.highestRate).toEqual({ id: "l", name: "Loan", rateBp: 1200 });
    // ₹75,000 at 12% a year = ₹750 a month.
    expect(monthlyInterestMinor(rupees(75_000), 1200)).toBe(rupees(750));
  });
});

describe("income", () => {
  it("lists the next expected pay; nothing late in the sample", () => {
    const list = expectedPayments(w.incomeSources, w.incomeRecords, today);
    expect(list.map((p) => [p.sourceName, p.date, p.status])).toEqual([["Acme Technologies", "2027-01-01", "expected"]]);
  });

  it("flags pay that passed its date without being recorded", () => {
    const late = w.incomeSources.map((s) => (s.id === "inc-salary" ? { ...s, nextExpectedDate: "2026-12-01" as IsoDate } : s));
    const list = expectedPayments(late, [], today);
    expect(list[0]).toMatchObject({ date: "2026-12-01", status: "awaiting", daysLate: 10 });
    expect(
      expectedPayments(
        late,
        [
          {
            sourceId: "inc-salary",
            expectedDate: "2026-12-01" as IsoDate,
            expectedMinor: rupees(28_000),
            status: "partially_received",
            receivedMinor: rupees(20_000),
          },
        ],
        today,
      )[0],
    ).toMatchObject({
      status: "partial",
      outstandingMinor: rupees(8_000),
    });
  });

  it("expected vs received for the month", () => {
    const e = expectedVsReceived(w.incomeSources, w.incomeRecords, w.transactions, december, today);
    expect(e).toMatchObject({
      expectedMinor: rupees(28_000),
      receivedMinor: rupees(33_000),
      receivedFromScheduledMinor: rupees(28_000),
      outstandingMinor: 0,
    });
    expect(e.coverage).toEqual({ available: true, basisPoints: 10_000 });
  });

  it("analytics use complete months only; salary history finds the raise", () => {
    const a = incomeAnalytics(monthlySeries(w.transactions, today, 12), today);
    expect(a.monthsWithIncome).toBe(6);
    expect(a.averageMonthlyMinor).toBe(rupees(28_750));
    expect(a.growth).toEqual({ available: true, basisPoints: 769 });
    const h = payHistory(w.transactions, "inc-salary");
    expect(h.changes).toEqual([
      { date: "2026-09-01", fromMinor: rupees(26_000), toMinor: rupees(28_000), change: { available: true, basisPoints: 769 } },
    ]);
  });

  it("moves schedules on after a payment", () => {
    const salary = w.incomeSources[0]!;
    expect(nextIncomeDate(salary, "2027-01-01" as IsoDate)).toBe("2027-02-01");
    const rent = w.rules[0]!;
    expect(nextRuleDate(rent, "2027-01-05" as IsoDate)).toBe("2027-02-05");
    expect(nextRuleDate({ ...rent, endDate: "2027-01-31" as IsoDate }, "2027-01-05" as IsoDate)).toBeNull();
  });
});

describe("forecast", () => {
  const baseline = spendingBaseline(w.transactions, today);
  const f = forecast({
    today,
    horizonDays: 30,
    startingCashMinor: rupees(53_800),
    incomeSources: w.incomeSources,
    rules: w.rules,
    baseline,
    irregularMonthlyMinor: rupees(2_000),
    salarySourceIds: new Set(["inc-salary"]),
  });

  it("uses recent everyday spending, leaving out confirmed commitments", () => {
    expect(baseline.days).toBe(90);
    expect(baseline.window).toEqual({ start: "2026-09-12", end: "2026-12-10" });
    expect(baseline.dailyMinor).toBeGreaterThan(0);
  });

  it("expected closing = cash + scheduled income − commitments − everyday spending", () => {
    const e = f.scenarios.expected;
    expect(e.incomeMinor).toBe(rupees(28_000));
    expect(e.scheduledOutMinor).toBe(rupees(199 + 1_000 + 6_700));
    expect(e.closingMinor).toBe(rupees(53_800) + e.incomeMinor - e.scheduledOutMinor - baseline.dailyMinor * 30);
    expect(f.points).toHaveLength(30);
    expect(f.points.at(-1)!.expected).toBe(e.closingMinor);
  });

  it("orders the scenarios and states its assumptions", () => {
    expect(f.scenarios.conservative.closingMinor).toBeLessThan(f.scenarios.expected.closingMinor);
    expect(f.scenarios.optimistic.closingMinor).toBeGreaterThan(f.scenarios.expected.closingMinor);
    expect(f.assumptions.some((a) => a.includes("Irregular income (Freelance clients)"))).toBe(true);
  });

  it("applies scenario changes", () => {
    const g = forecast({
      today,
      horizonDays: 30,
      startingCashMinor: rupees(53_800),
      incomeSources: w.incomeSources,
      rules: w.rules,
      baseline,
      irregularMonthlyMinor: 0,
      salarySourceIds: new Set(),
      adjustments: { incomeChangeBp: -5_000, oneOff: { date: "2026-12-20" as IsoDate, amountMinor: rupees(60_000), label: "laptop" } },
    });
    expect(g.scenarios.expected.incomeMinor).toBe(rupees(14_000));
    expect(g.scenarios.expected.shortfallDate).toBe("2026-12-20");
  });

  it("emergency coverage = liquid cash ÷ average monthly spending", () => {
    const e = emergencyCoverage(rupees(53_800), [rupees(15_600), rupees(15_000), 0, rupees(14_400)]);
    expect(e.monthsUsed).toBe(3);
    expect(e.monthlyEssentialMinor).toBe(rupees(15_000));
    expect(e.coverage).toEqual({ available: true, basisPoints: 35_867 });
    expect(e.gapMinor).toBe(rupees(90_000 - 53_800));
    expect(emergencyCoverage(rupees(100), []).coverage.available).toBe(false);
  });
});

describe("transaction query", () => {
  it("filters by a parent category including its sub-categories, newest first", () => {
    const page = queryTransactions(
      w.transactions,
      parseTransactionFilters({ category: cat("food"), from: "2026-12-01", to: "2026-12-31" }),
      w.categories,
    );
    expect(page.rows.map((t) => t.title)).toEqual(["Dinner with friends", "BigBasket"]);
  });

  it("searches titles and tags, paginates and sorts", () => {
    expect(queryTransactions(w.transactions, parseTransactionFilters({ q: "friends" }), w.categories).total).toBe(1);
    const p = queryTransactions(
      w.transactions,
      parseTransactionFilters({ size: "25", page: "2", sort: "amount", dir: "asc" }),
      w.categories,
    );
    expect(p.page).toBe(2);
    expect(p.rows).toHaveLength(25);
    expect(p.rows[0]!.amountMinor).toBeGreaterThanOrEqual(p.matches[24]!.amountMinor);
    expect(
      queryTransactions(w.transactions, parseTransactionFilters({ status: "pending" }), w.categories).rows.map((t) => t.title),
    ).toEqual(["Amazon order"]);
  });

  it("ignores junk in the URL", () => {
    const f = parseTransactionFilters({ sort: "evil", dir: "sideways", page: "-4", size: "999", from: "2026-02-30", type: "gift" });
    expect(f).toMatchObject({ sort: "date", dir: "desc", page: 1, size: 25, from: undefined, type: undefined });
  });
});

describe("notifications and observations", () => {
  const input = {
    today,
    currency: "INR",
    prefs: {},
    rules: w.rules,
    budgets: w.budgets,
    categories: w.categories,
    entries: w.transactions,
    incomeSources: w.incomeSources,
    incomeRecords: w.incomeRecords,
    goals: w.goals,
  };

  it("derives budget and goal alerts with stable keys", () => {
    const keys = generateNotifications(input)
      .map((n) => n.dedupeKey)
      .sort();
    expect(keys).toEqual(
      [
        "budget:bud-all:2026-12-01:75",
        "budget:bud-food:2026-12-01:75",
        "budget:bud-transport:2026-12-01:50",
        "budget:bud-utilities:2026-12-01:75",
        "goal:goal-emergency:25",
        "goal:goal-goa:100",
        "goal:goal-laptop:25",
      ].sort(),
    );
    expect(generateNotifications(input)).toEqual(generateNotifications(input));
  });

  it("respects switched-off kinds and reminds about bills inside their window", () => {
    expect(generateNotifications({ ...input, prefs: { budget_threshold: false, goal_milestone: false } })).toHaveLength(0);
    const soon = generateNotifications({
      ...input,
      today: "2026-12-12" as IsoDate,
      prefs: { budget_threshold: false, goal_milestone: false },
    });
    expect(soon.map((n) => n.title)).toEqual(["Streaming subscription is due in 2 days"]);
  });

  it("observations state their figures and link to the source", () => {
    const period = { ...december, label: "December 2026" };
    const previous = { ...november, label: "November 2026" };
    const obs = observations({
      today,
      currency: "INR",
      period,
      previous,
      entries: w.transactions,
      categories: w.categories,
      budgets: w.budgets,
      expectedPay: [],
      emergency: emergencyCoverage(rupees(53_800), [rupees(15_000)]),
      upcomingBills: { count: 2, totalMinor: rupees(1_199), days: 14 },
    });
    expect(obs.find((o) => o.id === "budget-bud-food")?.title).toBe("Food budget is 80% used");
    expect(obs.find((o) => o.id === "pending")?.title).toBe("1 pending transaction not counted yet");
    expect(obs.find((o) => o.id === "emergency")?.title).toBe("Cash covers 3.6 months of spending");
    for (const o of obs) expect(o.href.startsWith("/")).toBe(true);
  });
});

describe("reports", () => {
  const period = resolvePeriod("this-month", today);

  it("builds every report type from the sample data", () => {
    for (const r of REPORT_TYPES) {
      for (const preset of ["this-month", "financial-year", "last-6-months"] as const) {
        const doc = buildReport(w, r.id, resolvePeriod(preset, today), "2026-12-11T10:00:00.000Z");
        expect(doc.title.length).toBeGreaterThan(0);
        expect(doc.notes.length).toBeGreaterThan(0);
        for (const s of doc.sections)
          for (const row of s.table.rows) for (const c of s.table.columns) expect(c.key in row || row[c.key] === undefined).toBe(true);
      }
    }
  });

  it("the monthly statement agrees with the Overview", () => {
    const doc = buildReport(w, "statement", period, "2026-12-11T10:00:00.000Z");
    expect(doc.title).toBe("Monthly statement · December 2026");
    const m = Object.fromEntries(doc.metrics.map((x) => [x.label, x.value]));
    expect(m.Income).toBe(rupees(33_000));
    expect(m.Expenses).toBe(rupees(16_200));
    expect(m["Savings rate"]).toBe(5091);
    expect(m["Net worth at 11 Dec 2026"]).toBe(rupees(60_300));
    expect(m["Closing cash"]).toBe(rupees(53_800));
  });

  it("exports a CSV block per section with the period and notes", () => {
    const doc = buildReport(w, "expense", period, "2026-12-11T10:00:00.000Z");
    const rows = reportToCsvRows(doc, (v) => (v === null ? "" : String(v)));
    expect(rows[1]).toEqual(["Period", "2026-12-01 to 2026-12-31"]);
    expect(rows.some((r) => r[0] === "By category")).toBe(true);
    expect(rows.at(-1)![0]).toContain("Average per day");
  });
});
