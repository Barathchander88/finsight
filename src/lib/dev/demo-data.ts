/**
 * DEVELOPMENT DEMONSTRATION DATA — PRD §32.
 *
 * Fictional records used only by the development preview (/preview) to show
 * the complete interface without a database. They are records, not totals:
 * every figure on screen is still computed by the calculation engine.
 *
 * The PRD §32 figures are kept exact for the current month and for balances:
 * accounts ₹25,000 / ₹10,000 / ₹3,000 / card ₹5,000 owed, salary ₹28,000,
 * freelance ₹5,000, rent ₹6,700, food ₹4,000, transport ₹1,500, family ₹3,000,
 * utilities ₹1,000, emergency fund target ₹50,000, mutual funds ₹10,000 → ₹10,500,
 * card debt ₹5,000. Earlier months are dated on or before the opening-balance
 * date, so they feed reports and trends without moving any balance.
 * supabase/seed.sql holds the same current-month records.
 *
 * Never imported by production routes; /preview returns 404 in production.
 */
import type {
  AccountInput,
  GoalInput,
  HoldingInput,
  IncomeSourceInput,
  LedgerEntryInput,
  LiabilityInput,
  RecurringRuleInput,
} from "@/lib/calculations/types";
import { DEFAULT_EXPENSE_GROUPS, DEFAULT_INCOME_CATEGORIES, INCOME_CATEGORY_COLOUR } from "@/lib/data/default-categories";
import type {
  Account,
  Budget,
  Category,
  Goal,
  GoalContribution,
  Holding,
  ImportBatch,
  IncomeRecord,
  IncomeSource,
  Liability,
  Occurrence,
  PaymentMethod,
  RecurringRule,
  Transaction,
} from "@/lib/data/rows";
import { type IsoDate, addDays, addMonths, clampedDay, dateParts, startOfMonth } from "@/lib/finance/dates";
import type { Workspace } from "@/lib/workspace/types";

const rupees = (value: number) => value * 100;

export const DEMO_USER = { name: "Demo User", email: "demo@finsight.local" };

/** Category id for a default category key, e.g. demoCategoryId("food", "groceries"). */
export function demoCategoryId(group: string, child?: string): string {
  return child ? `cat-${group}-${child}` : `cat-${group}`;
}

function demoCategories(): Category[] {
  const out: Category[] = [];
  for (const g of DEFAULT_EXPENSE_GROUPS) {
    out.push({
      id: demoCategoryId(g.key),
      name: g.name,
      type: "expense",
      parentId: null,
      colour: g.colour,
      icon: g.icon,
      isDefault: true,
      isArchived: false,
    });
    for (const c of g.children) {
      out.push({
        id: demoCategoryId(g.key, c.key),
        name: c.name,
        type: "expense",
        parentId: demoCategoryId(g.key),
        colour: g.colour,
        icon: null,
        isDefault: true,
        isArchived: false,
      });
    }
  }
  for (const c of DEFAULT_INCOME_CATEGORIES) {
    out.push({
      id: demoCategoryId("income", c.key),
      name: c.name,
      type: "income",
      parentId: null,
      colour: INCOME_CATEGORY_COLOUR,
      icon: "arrow-down-left",
      isDefault: true,
      isArchived: false,
    });
  }
  return out;
}

interface TxOptions {
  title: string;
  category?: string | null;
  method?: PaymentMethod;
  status?: "posted" | "pending";
  incomeSourceId?: string;
  group?: string;
  importBatchId?: string;
  source?: Transaction["source"];
  tags?: string[];
}

export function demoWorkspace(today: IsoDate): Workspace {
  const { year, month, day: todayDay } = dateParts(today);
  const monthStart = startOfMonth(today);
  const openingDate = addDays(monthStart, -1);
  /** A day this month, never later than today. */
  const thisMonth = (day: number) => clampedDay(year, month, Math.min(day, todayDay));
  /** A day `back` months ago (1 = last month). */
  const monthsAgo = (back: number, day: number) => {
    const { year: y, month: m } = dateParts(addMonths(monthStart, -back));
    return clampedDay(y, m, day);
  };
  const nextMonth = (day: number) => addDays(clampedDay(year, month, 31), day);
  const cat = demoCategoryId;

  const account = (
    id: string,
    name: string,
    type: Account["type"],
    institution: string | null,
    opening: number,
    creditLimit: number | null = null,
  ): Account => ({
    id,
    name,
    type,
    nature: type === "credit_card" ? "liability" : "asset",
    institution,
    currency: "INR",
    openingBalanceMinor: rupees(opening),
    openingBalanceDate: openingDate,
    creditLimitMinor: creditLimit === null ? null : rupees(creditLimit),
    isActive: true,
  });
  const accounts: Account[] = [
    account("acc-primary", "Primary Bank", "savings", "State Bank of India", 25_000),
    account("acc-secondary", "Secondary Bank", "savings", "HDFC Bank", 10_000),
    account("acc-cash", "Cash Wallet", "cash", null, 3_000),
    account("acc-card", "Credit Card", "credit_card", "ICICI Bank", 5_000, 60_000),
  ];
  const nature = new Map(accounts.map((a) => [a.id, a.nature]));

  const transactions: Transaction[] = [];
  let n = 0;
  /** direction: +1 money arrives in the account, −1 money leaves it. */
  const add = (type: Transaction["type"], accountId: string, amount: number, direction: 1 | -1, date: IsoDate, o: TxOptions): string => {
    n += 1;
    const id = `tx-${String(n).padStart(3, "0")}`;
    const isAsset = nature.get(accountId) === "asset";
    transactions.push({
      id,
      accountId,
      categoryId: o.category ?? null,
      type,
      status: o.status ?? "posted",
      amountMinor: rupees(amount),
      accountDeltaMinor: rupees(amount) * (isAsset ? direction : -direction),
      date,
      deleted: false,
      title: o.title,
      paymentMethod: o.method ?? null,
      transferGroupId: o.group ?? null,
      externalReference: null,
      notes: null,
      tags: o.tags ?? [],
      source: o.source ?? (o.importBatchId ? "import" : "manual"),
      importBatchId: o.importBatchId ?? null,
      incomeSourceId: o.incomeSourceId ?? null,
      liabilityId: null,
      createdAt: `${date}T09:00:00.000Z`,
    });
    return id;
  };
  const expense = (accountId: string, amount: number, date: IsoDate, o: TxOptions) => add("expense", accountId, amount, -1, date, o);
  const income = (accountId: string, amount: number, date: IsoDate, o: TxOptions) => add("income", accountId, amount, 1, date, o);
  const transfer = (from: string, to: string, amount: number, date: IsoDate, title: string) => {
    const group = `grp-${n + 1}`;
    add("transfer", from, amount, -1, date, { title, group, method: "net_banking" });
    add("transfer", to, amount, 1, date, { title, group, method: "net_banking" });
  };

  const incomeRecords: IncomeRecord[] = [];
  const occurrences: Occurrence[] = [];
  const salaryPaid = (date: IsoDate, amount: number) => {
    income("acc-primary", amount, date, {
      title: "Salary · Acme Technologies",
      category: cat("income", "salary"),
      method: "net_banking",
      incomeSourceId: "inc-salary",
    });
    incomeRecords.push({
      id: `ir-${date}`,
      sourceId: "inc-salary",
      expectedDate: date,
      expectedMinor: rupees(amount),
      status: "received",
      receivedMinor: rupees(amount),
      receivedDate: date,
      note: null,
    });
  };
  const paid = (ruleId: string, date: IsoDate, expected: number, txId: string) => {
    occurrences.push({
      id: `occ-${ruleId}-${date}`,
      ruleId,
      date,
      expectedMinor: rupees(expected),
      status: "confirmed",
      transactionId: txId,
    });
  };
  const rent = (date: IsoDate) =>
    paid(
      "rule-rent",
      date,
      6_700,
      expense("acc-primary", 6_700, date, {
        title: "Rent · Flat 4B",
        category: cat("housing", "rent"),
        method: "net_banking",
        source: "recurring",
      }),
    );
  const family = (date: IsoDate) =>
    paid(
      "rule-family",
      date,
      3_000,
      expense("acc-primary", 3_000, date, {
        title: "Sent to parents",
        category: cat("family", "parents"),
        method: "upi",
        source: "recurring",
      }),
    );
  const utilities = (date: IsoDate, amount: number) =>
    paid(
      "rule-utilities",
      date,
      1_000,
      expense("acc-primary", amount, date, {
        title: "Electricity & internet",
        category: cat("housing", "utilities"),
        method: "auto_debit",
        source: "recurring",
      }),
    );

  // -------------------------------------------------------------------------
  // History, six to two months ago. Dated before the opening balance, so it
  // informs reports and trends without changing any current balance.
  // -------------------------------------------------------------------------
  const IMPORT_ID = "imp-card";
  const history = [
    {
      back: 6,
      salary: 26_000,
      freelance: 0,
      groceries: 3_200,
      restaurant: 1_600,
      cab: 1_600,
      power: 1_010,
      shopping: 0,
      health: 0,
      refund: 0,
    },
    {
      back: 5,
      salary: 26_000,
      freelance: 6_500,
      groceries: 2_950,
      restaurant: 2_300,
      cab: 1_250,
      power: 940,
      shopping: 2_200,
      health: 0,
      refund: 0,
    },
    {
      back: 4,
      salary: 26_000,
      freelance: 0,
      groceries: 3_400,
      restaurant: 1_100,
      cab: 1_450,
      power: 1_050,
      shopping: 0,
      health: 850,
      refund: 0,
    },
    {
      back: 3,
      salary: 28_000,
      freelance: 4_000,
      groceries: 2_850,
      restaurant: 1_900,
      cab: 1_700,
      power: 1_120,
      shopping: 4_500,
      health: 0,
      refund: 1_200,
    },
    {
      back: 2,
      salary: 28_000,
      freelance: 0,
      groceries: 3_100,
      restaurant: 1_400,
      cab: 1_300,
      power: 980,
      shopping: 0,
      health: 0,
      refund: 0,
    },
  ];
  for (const h of history) {
    const d = (day: number) => monthsAgo(h.back, day);
    const imported = h.back === 2 ? IMPORT_ID : undefined;
    salaryPaid(d(1), h.salary);
    if (h.freelance) {
      income("acc-secondary", h.freelance, d(22), {
        title: "Freelance · logo design",
        category: cat("income", "freelance"),
        method: "upi",
        incomeSourceId: "inc-freelance",
      });
    }
    rent(d(5));
    family(d(10));
    expense("acc-card", h.groceries, d(12), {
      title: "BigBasket",
      category: cat("food", "groceries"),
      method: "card",
      importBatchId: imported,
    });
    expense("acc-card", h.restaurant, d(18), {
      title: "Dinner out",
      category: cat("food", "restaurant"),
      method: "card",
      importBatchId: imported,
    });
    expense("acc-cash", h.cab, d(15), { title: "Auto and cabs", category: cat("transport", "cab"), method: "cash" });
    utilities(d(20), h.power);
    expense("acc-card", 199, d(14), {
      title: "Streaming subscription",
      category: cat("lifestyle", "subscriptions"),
      method: "card",
      importBatchId: imported,
    });
    if (h.shopping) {
      expense("acc-card", h.shopping, d(24), {
        title: h.back === 3 ? "Festival shopping" : "Myntra",
        category: cat("lifestyle", "shopping"),
        method: "card",
        tags: h.back === 3 ? ["festival"] : [],
      });
    }
    if (h.refund)
      add("refund", "acc-card", h.refund, 1, d(27), { title: "Return · kurta", category: cat("lifestyle", "shopping"), method: "card" });
    if (h.health) expense("acc-primary", h.health, d(9), { title: "Clinic visit", category: cat("personal", "healthcare"), method: "upi" });
    // Regular payments with no commitment set up yet, as an imported statement
    // would show them: the Recurring page offers to add them (gym skipped one month).
    expense("acc-primary", 649, d(7), {
      title: `UPI/NETFLIX COM/41236${String(h.back).padStart(7, "0")}/Pay`,
      category: cat("lifestyle", "subscriptions"),
      method: "upi",
    });
    if (h.back !== 4) {
      expense("acc-primary", 1_500, d(3), { title: "CULT FIT GYM MEMBERSHIP", category: cat("personal", "fitness"), method: "upi" });
    }
    expense("acc-primary", h.back === 4 ? 1_236 : 1_178, d(16), {
      title: "ACT FIBERNET BROADBAND BILL",
      category: cat("housing", "utilities"),
      method: "auto_debit",
    });
    transfer("acc-primary", "acc-card", h.groceries + h.restaurant + 199 + h.shopping - h.refund, d(26), "Credit card bill");
  }

  // -------------------------------------------------------------------------
  // Last month (the comparison period).
  // -------------------------------------------------------------------------
  const lm = (day: number) => monthsAgo(1, day);
  salaryPaid(lm(1), 28_000);
  rent(lm(5));
  family(lm(10));
  expense("acc-card", 3_600, lm(14), { title: "Groceries and household", category: cat("food", "groceries"), method: "card" });
  expense("acc-cash", 1_200, lm(18), { title: "Auto and cabs", category: cat("transport", "cab"), method: "cash" });
  utilities(lm(20), 1_100);

  // -------------------------------------------------------------------------
  // This month (PRD §32).
  // -------------------------------------------------------------------------
  salaryPaid(thisMonth(1), 28_000);
  income("acc-primary", 5_000, thisMonth(3), {
    title: "Freelance · website fixes",
    category: cat("income", "freelance"),
    method: "upi",
    incomeSourceId: "inc-freelance",
  });
  rent(thisMonth(5));
  expense("acc-card", 2_400, thisMonth(6), { title: "BigBasket", category: cat("food", "groceries"), method: "card" });
  expense("acc-cash", 900, thisMonth(7), { title: "Auto and cabs", category: cat("transport", "cab"), method: "cash" });
  expense("acc-card", 1_600, thisMonth(8), {
    title: "Dinner with friends",
    category: cat("food", "restaurant"),
    method: "card",
    tags: ["friends"],
  });
  expense("acc-primary", 600, thisMonth(8), { title: "Petrol", category: cat("transport", "fuel"), method: "upi" });
  utilities(thisMonth(9), 1_000);
  family(thisMonth(10));
  // Paying the card from the bank is a transfer (two legs), never a second expense.
  transfer("acc-primary", "acc-card", 5_000, thisMonth(9), "Credit card bill");
  // Pending: shown apart and never counted until it posts.
  expense("acc-card", 1_299, today, { title: "Amazon order", category: cat("lifestyle", "shopping"), method: "card", status: "pending" });

  const importedRows = transactions.filter((t) => t.importBatchId === IMPORT_ID).length;
  const importBatches: ImportBatch[] = [
    {
      id: IMPORT_ID,
      filename: "icici-card-statement.csv",
      totalRows: importedRows + 2,
      successfulRows: importedRows,
      rejectedRows: 1,
      duplicateRows: 1,
      status: "completed",
      createdAt: `${monthsAgo(1, 2)}T10:30:00.000Z`,
      completedAt: `${monthsAgo(1, 2)}T10:30:04.000Z`,
    },
  ];

  const incomeSources: IncomeSource[] = [
    {
      id: "inc-salary",
      name: "Acme Technologies",
      incomeType: "salary",
      netAmountMinor: rupees(28_000),
      grossMinor: rupees(32_500),
      deductionsMinor: rupees(4_500),
      frequency: "monthly",
      nextExpectedDate: nextMonth(1),
      config: { dayOfMonth: 1 },
      defaultAccountId: "acc-primary",
      isActive: true,
    },
    {
      id: "inc-freelance",
      name: "Freelance clients",
      incomeType: "freelance",
      netAmountMinor: rupees(5_000),
      grossMinor: null,
      deductionsMinor: null,
      frequency: "irregular",
      nextExpectedDate: null,
      config: {},
      defaultAccountId: "acc-secondary",
      isActive: true,
    },
  ];

  const rule = (
    id: string,
    title: string,
    kind: RecurringRule["kind"],
    amount: number,
    frequency: RecurringRule["frequency"],
    nextDueDate: IsoDate,
    categoryId: string,
    accountId: string,
    status: RecurringRule["status"] = "active",
    reminderDays = 3,
  ): RecurringRule => ({
    id,
    title,
    kind,
    amountMinor: rupees(amount),
    direction: "outflow",
    frequency,
    nextDueDate,
    endDate: null,
    config: {},
    isActive: status === "active",
    status,
    transactionType: "expense",
    categoryId,
    accountId,
    reminderDays,
  });
  const rules: RecurringRule[] = [
    rule("rule-rent", "Rent", "rent", 6_700, "monthly", nextMonth(5), cat("housing", "rent"), "acc-primary"),
    rule("rule-family", "Family support", "family_support", 3_000, "monthly", nextMonth(10), cat("family", "parents"), "acc-primary"),
    rule(
      "rule-utilities",
      "Electricity & internet",
      "bills",
      1_000,
      "monthly",
      todayDay < 20 ? clampedDay(year, month, 20) : nextMonth(20),
      cat("housing", "utilities"),
      "acc-primary",
    ),
    rule(
      "rule-ott",
      "Streaming subscription",
      "subscription",
      199,
      "monthly",
      addDays(today, 3),
      cat("lifestyle", "subscriptions"),
      "acc-card",
      "active",
      2,
    ),
    rule(
      "rule-insurance",
      "Health insurance",
      "insurance",
      12_000,
      "annually",
      clampedDay(year + 1, 3, 15),
      cat("financial", "insurance"),
      "acc-primary",
      "paused",
      7,
    ),
  ];

  const budgetStart = clampedDay(month >= 4 ? year : year - 1, 4, 1);
  const budget = (id: string, name: string, categoryId: string | null, amount: number, rollover: boolean, threshold: number): Budget => ({
    id,
    name,
    categoryId,
    amountMinor: rupees(amount),
    period: "monthly",
    startDate: budgetStart,
    endDate: null,
    rollover,
    alertThresholdPercent: threshold,
  });
  const budgets: Budget[] = [
    budget("bud-food", "Food", cat("food"), 5_000, false, 75),
    budget("bud-transport", "Getting around", cat("transport"), 2_000, true, 90),
    budget("bud-utilities", "Utilities", cat("housing", "utilities"), 1_200, false, 75),
    budget("bud-lifestyle", "Lifestyle", cat("lifestyle"), 3_000, false, 75),
    budget("bud-all", "All spending", null, 20_000, false, 90),
  ];

  const goals: Goal[] = [
    {
      id: "goal-emergency",
      name: "Emergency fund",
      category: "emergency_fund",
      targetMinor: rupees(50_000),
      currentMinor: rupees(15_000),
      targetDate: clampedDay(year + 1, month, 28),
      priority: "high",
      status: "active",
      description: "Six months of essential costs, kept in the secondary bank.",
      createdAt: `${monthsAgo(4, 1)}T08:00:00.000Z`,
    },
    {
      id: "goal-laptop",
      name: "New laptop",
      category: "electronics",
      targetMinor: rupees(80_000),
      currentMinor: rupees(32_000),
      targetDate: addMonths(monthStart, 8),
      priority: "medium",
      status: "active",
      description: null,
      createdAt: `${monthsAgo(5, 1)}T08:00:00.000Z`,
    },
    {
      id: "goal-goa",
      name: "Goa trip",
      category: "travel",
      targetMinor: rupees(25_000),
      currentMinor: rupees(25_000),
      targetDate: null,
      priority: "low",
      status: "achieved",
      description: "Booked for the long weekend.",
      createdAt: `${monthsAgo(6, 1)}T08:00:00.000Z`,
    },
  ];
  const contributions: GoalContribution[] = [];
  const contribute = (goalId: string, amount: number, date: IsoDate, notes: string | null = null) =>
    contributions.push({
      id: `gc-${contributions.length + 1}`,
      goalId,
      amountMinor: rupees(amount),
      date,
      sourceAccountId: "acc-secondary",
      notes,
    });
  contribute("goal-emergency", 5_000, monthsAgo(3, 2));
  contribute("goal-emergency", 5_000, monthsAgo(2, 2));
  contribute("goal-emergency", 5_000, monthsAgo(1, 2), "Monthly top-up");
  contribute("goal-laptop", 12_000, monthsAgo(5, 3));
  contribute("goal-laptop", 10_000, monthsAgo(3, 3));
  contribute("goal-laptop", 12_000, monthsAgo(2, 3));
  contribute("goal-laptop", -2_000, monthsAgo(1, 20), "Used for a phone repair");
  contribute("goal-goa", 15_000, monthsAgo(6, 4));
  contribute("goal-goa", 10_000, monthsAgo(4, 4));
  contributions.reverse();

  const holdings: Holding[] = [
    {
      id: "hold-index",
      name: "Nifty 50 index fund",
      assetType: "mutual_fund",
      institution: "Sample AMC",
      investmentDate: monthsAgo(6, 10),
      units: "38.42710000",
      investedMinor: rupees(6_000),
      currentValueMinor: rupees(6_450),
      valuationDate: monthStart,
      notes: "Monthly SIP paused for now.",
    },
    {
      id: "hold-liquid",
      name: "Liquid fund",
      assetType: "mutual_fund",
      institution: "Sample AMC",
      investmentDate: monthsAgo(4, 10),
      units: "3.11850000",
      investedMinor: rupees(4_000),
      currentValueMinor: rupees(4_050),
      valuationDate: monthStart,
      notes: null,
    },
  ];

  const liabilities: Liability[] = [
    {
      id: "debt-card",
      name: "Credit Card",
      lender: "ICICI Bank",
      type: "credit_card",
      originalPrincipalMinor: null,
      outstandingMinor: rupees(5_000),
      interestRateBp: 4200,
      monthlyPaymentMinor: null,
      minimumDueMinor: rupees(250),
      nextDueDate: nextMonth(9),
      startDate: null,
      expectedClosureDate: null,
      linkedAccountId: "acc-card",
    },
  ];

  return {
    mode: "preview",
    settings: {
      currency: "INR",
      locale: "en-IN",
      dateFormat: "D MMM YYYY",
      timezone: "Asia/Kolkata",
      today,
      fiscalYearStartMonth: 4,
      defaultPeriod: "this-month",
    },
    user: DEMO_USER,
    ai: { enabled: false, consentAt: null, provider: "anthropic", retention: "none" },
    notificationPrefs: {},
    accounts,
    categories: demoCategories(),
    transactions: transactions.sort((a, b) => (a.date === b.date ? a.id.localeCompare(b.id) : a.date < b.date ? -1 : 1)),
    incomeSources,
    incomeRecords,
    rules,
    occurrences,
    budgets,
    goals,
    contributions,
    liabilities,
    liabilityPayments: [],
    holdings,
    importBatches,
    notifications: [],
  };
}

/** Engine-level view of the sample data (used by the Overview and its tests). */
export interface DemoDataset {
  user: { name: string; email: string };
  accounts: AccountInput[];
  entries: LedgerEntryInput[];
  holdings: HoldingInput[];
  liabilities: LiabilityInput[];
  incomeSources: IncomeSourceInput[];
  rules: RecurringRuleInput[];
  goals: GoalInput[];
}

export function demoDataset(today: IsoDate): DemoDataset {
  const w = demoWorkspace(today);
  return {
    user: DEMO_USER,
    accounts: w.accounts,
    entries: w.transactions,
    holdings: w.holdings,
    liabilities: w.liabilities,
    incomeSources: w.incomeSources,
    rules: w.rules,
    goals: w.goals.filter((g) => g.status !== "archived"),
  };
}
