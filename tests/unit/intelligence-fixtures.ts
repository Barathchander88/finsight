/**
 * Hand-built workspaces for the decision-tool tests. Starts from the demo's
 * settings and categories with every record removed, then adds exactly what a
 * test needs, so each expected figure can be worked out by hand.
 */
import type {
  Account,
  Budget,
  Goal,
  GoalContribution,
  IncomeSource,
  Liability,
  Occurrence,
  RecurringRule,
  Transaction,
} from "@/lib/data/rows";
import { demoCategoryId, demoWorkspace } from "@/lib/dev/demo-data";
import type { IsoDate } from "@/lib/finance/dates";
import { emptyWorkspace } from "@/lib/views/overview";
import type { Workspace } from "@/lib/workspace/types";

export const TODAY = "2026-12-11" as IsoDate;
export const d = (s: string) => s as IsoDate;
export const rs = (rupees: number) => Math.round(rupees * 100);
export const cat = demoCategoryId;

export function blank(today: IsoDate = TODAY): Workspace {
  return emptyWorkspace(demoWorkspace(today));
}

export function account(id: string, openingRupees: number, o: Partial<Account> = {}): Account {
  const type = o.type ?? "savings";
  return {
    id,
    name: o.name ?? id,
    type,
    nature: type === "credit_card" ? "liability" : "asset",
    currency: "INR",
    openingBalanceMinor: rs(openingRupees),
    openingBalanceDate: d("2025-12-31"),
    isActive: true,
    institution: null,
    creditLimitMinor: null,
    ...o,
  };
}

let n = 0;
export function tx(
  type: Transaction["type"],
  date: string,
  rupees: number,
  o: Partial<Transaction> & { liability?: boolean } = {},
): Transaction {
  n += 1;
  const amountMinor = rs(rupees);
  const direction = type === "income" || type === "refund" ? 1 : -1;
  const { liability, ...rest } = o;
  return {
    id: `t-${n}`,
    accountId: "acc-1",
    categoryId: null,
    type,
    status: "posted",
    amountMinor,
    accountDeltaMinor: amountMinor * direction * (liability ? -1 : 1),
    date: d(date),
    deleted: false,
    title: `${type} ${n}`,
    paymentMethod: null,
    transferGroupId: null,
    externalReference: null,
    notes: null,
    tags: [],
    source: "manual",
    importBatchId: null,
    incomeSourceId: null,
    liabilityId: null,
    createdAt: `${date}T09:00:00.000Z`,
    ...rest,
  };
}

export const spend = (date: string, rupees: number, category = cat("food", "groceries"), o: Partial<Transaction> = {}) =>
  tx("expense", date, rupees, { categoryId: category, ...o });
export const earn = (date: string, rupees: number, o: Partial<Transaction> = {}) =>
  tx("income", date, rupees, { categoryId: cat("income", "salary"), ...o });

export function salary(rupees: number, next: string, o: Partial<IncomeSource> = {}): IncomeSource {
  return {
    id: "inc-salary",
    name: "Employer",
    incomeType: "salary",
    netAmountMinor: rs(rupees),
    grossMinor: null,
    deductionsMinor: null,
    frequency: "monthly",
    nextExpectedDate: d(next),
    config: { dayOfMonth: Number(next.slice(8, 10)) },
    defaultAccountId: "acc-1",
    isActive: true,
    ...o,
  };
}

export function rule(id: string, title: string, rupees: number, next: string, o: Partial<RecurringRule> = {}): RecurringRule {
  return {
    id,
    title,
    kind: "bills",
    amountMinor: rs(rupees),
    direction: "outflow",
    frequency: "monthly",
    nextDueDate: d(next),
    endDate: null,
    config: {},
    isActive: true,
    status: "active",
    transactionType: "expense",
    categoryId: null,
    accountId: "acc-1",
    reminderDays: 3,
    ...o,
  };
}

export function goal(id: string, targetRupees: number, currentRupees: number, targetDate: string | null, o: Partial<Goal> = {}): Goal {
  return {
    id,
    name: id,
    category: "other",
    targetMinor: rs(targetRupees),
    currentMinor: rs(currentRupees),
    targetDate: targetDate ? d(targetDate) : null,
    priority: "medium",
    status: "active",
    description: null,
    createdAt: "2026-01-01T00:00:00.000Z",
    ...o,
  } as Goal;
}

export function contribution(goalId: string, rupees: number, date: string): GoalContribution {
  n += 1;
  return { id: `gc-${n}`, goalId, amountMinor: rs(rupees), date: d(date), sourceAccountId: null, notes: null };
}

export function budget(id: string, categoryId: string | null, rupees: number, o: Partial<Budget> = {}): Budget {
  return {
    id,
    name: id,
    categoryId,
    amountMinor: rs(rupees),
    period: "monthly",
    startDate: d("2026-01-01"),
    endDate: null,
    rollover: false,
    alertThresholdPercent: 80,
    ...o,
  };
}

export function liability(id: string, outstandingRupees: number, o: Partial<Liability> = {}): Liability {
  return {
    id,
    name: id,
    lender: null,
    type: "personal_loan",
    originalPrincipalMinor: null,
    outstandingMinor: rs(outstandingRupees),
    interestRateBp: null,
    monthlyPaymentMinor: null,
    minimumDueMinor: null,
    nextDueDate: null,
    startDate: null,
    expectedClosureDate: null,
    linkedAccountId: null,
    ...o,
  } as Liability;
}

export function occurrence(ruleId: string, date: string, expectedRupees: number, transactionId: string): Occurrence {
  return { id: `occ-${ruleId}-${date}`, ruleId, date: d(date), expectedMinor: rs(expectedRupees), status: "confirmed", transactionId };
}

/** Six months of steady history: ₹50,000 pay on the 1st, ₹30,000 spending, Jun–Nov 2026. */
export function steadyHistory(): Transaction[] {
  const out: Transaction[] = [];
  for (const m of ["06", "07", "08", "09", "10", "11"]) {
    out.push(earn(`2026-${m}-01`, 50_000));
    out.push(spend(`2026-${m}-10`, 30_000));
  }
  return out;
}
