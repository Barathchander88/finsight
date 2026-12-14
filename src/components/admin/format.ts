/** Display helpers for the admin panel (Asia/Kolkata, en-IN). */
const dateTime = new Intl.DateTimeFormat("en-IN", {
  timeZone: "Asia/Kolkata",
  day: "numeric",
  month: "short",
  year: "numeric",
  hour: "2-digit",
  minute: "2-digit",
});
const dateOnly = new Intl.DateTimeFormat("en-IN", { timeZone: "Asia/Kolkata", day: "numeric", month: "short", year: "numeric" });
const dayShort = new Intl.DateTimeFormat("en-IN", { timeZone: "UTC", day: "numeric", month: "short" });
const count = new Intl.NumberFormat("en-IN");

export function fmtDateTime(iso: string | null | undefined): string {
  if (!iso) return "—";
  const d = new Date(iso);
  return Number.isNaN(d.getTime()) ? "—" : dateTime.format(d);
}

export function fmtDate(iso: string | null | undefined): string {
  if (!iso) return "—";
  const d = new Date(iso);
  return Number.isNaN(d.getTime()) ? "—" : dateOnly.format(d);
}

/** "2026-12-13" (a calendar day) → "13 Dec". */
export function fmtDay(day: string): string {
  const d = new Date(`${day}T00:00:00Z`);
  return Number.isNaN(d.getTime()) ? day : dayShort.format(d);
}

export function fmtCount(n: number): string {
  return count.format(n);
}

/** "42%" from a part and a whole; "—" when the whole is zero. */
export function fmtShare(part: number, whole: number): string {
  if (!whole) return "—";
  return `${Math.round((part / whole) * 100)}%`;
}

export const FEATURE_LABELS: Record<string, string> = {
  accounts: "Accounts",
  transactions: "Transactions",
  income: "Income",
  recurring: "Recurring payments",
  budgets: "Budgets",
  goals: "Savings goals",
  debts: "Debts",
  investments: "Investments",
  imports: "Statement imports",
  ai_analyst: "AI analyst",
  push: "Phone notifications",
  app_lock: "App lock (PIN)",
  ai_conversations: "AI conversations",
  notifications: "Notifications",
  income_sources: "Income sources",
};

export const NOTIFICATION_KIND_LABELS: Record<string, string> = {
  bill_due: "Bill due",
  budget_threshold: "Budget nearly used",
  budget_exceeded: "Budget exceeded",
  salary_expected: "Salary expected",
  salary_delayed: "Salary late",
  goal_milestone: "Goal milestone",
  goal_deadline: "Goal deadline",
  import_completed: "Import finished",
  unusual_spending: "Unusual spending",
  system: "System and announcements",
};

/** Mirrors ONBOARDING_STEPS in components/onboarding/onboarding-view.tsx; 0 = finished. */
export const ONBOARDING_STEP_LABELS: Record<number, string> = {
  1: "1. Welcome",
  2: "2. About you",
  3: "3. Your accounts",
  4: "4. Your income",
  5: "5. Regular commitments",
  6: "6. A savings goal",
  7: "7. Your starting point",
  0: "Finished",
};
