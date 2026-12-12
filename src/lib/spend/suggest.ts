/**
 * The quick spend screen's suggestions, all from the user's own history:
 * recent payees, the category a payee usually gets, the payment method used
 * last time, and "repeat last" shortcuts. Pure functions over the workspace.
 */
import type { Category, PaymentMethod, Transaction } from "@/lib/data/rows";
import { addDays, type IsoDate } from "@/lib/finance/dates";

export type SpendDirection = "expense" | "income";

/** Lowercase, no reference numbers or punctuation: "UPI/Swiggy/4123" → "upi swiggy". */
export function payeeKey(title: string): string {
  return title
    .toLowerCase()
    .replace(/[^a-z\s]+/g, " ")
    .replace(/\s+/g, " ")
    .trim();
}

/**
 * Words that point to one of FinSight's default categories, by its name. Used
 * only when the payee has no history yet. Matched against the user's own
 * category names, so renamed or deleted categories are simply skipped.
 */
const KEYWORDS: ReadonlyArray<{ words: readonly string[]; category: string; type: SpendDirection }> = [
  { words: ["swiggy", "zomato", "dominos", "pizza", "kfc", "mcdonald", "burger", "eatsure"], category: "Ordering food", type: "expense" },
  {
    words: ["bigbasket", "blinkit", "zepto", "instamart", "dmart", "grocery", "groceries", "supermarket", "vegetable", "milk", "kirana"],
    category: "Groceries",
    type: "expense",
  },
  {
    words: ["restaurant", "cafe", "hotel", "tea", "coffee", "chai", "bakery", "dinner", "lunch", "breakfast"],
    category: "Restaurant",
    type: "expense",
  },
  { words: ["uber", "ola", "rapido", "taxi", "cab", "autorickshaw"], category: "Cab", type: "expense" },
  { words: ["petrol", "diesel", "fuel", "bpcl", "hpcl", "iocl", "shell"], category: "Fuel", type: "expense" },
  { words: ["metro", "bus", "irctc", "train", "redbus", "flight", "indigo"], category: "Public transportation", type: "expense" },
  { words: ["amazon", "flipkart", "myntra", "ajio", "meesho", "nykaa", "shopping", "clothes"], category: "Shopping", type: "expense" },
  { words: ["netflix", "prime", "hotstar", "spotify", "youtube", "jiocinema", "subscription"], category: "Subscriptions", type: "expense" },
  { words: ["movie", "pvr", "inox", "bookmyshow", "cinema"], category: "Entertainment", type: "expense" },
  { words: ["rent"], category: "Rent", type: "expense" },
  {
    words: ["electricity", "eb", "tneb", "bescom", "water", "gas", "jio", "airtel", "vi", "bsnl", "broadband", "recharge", "wifi"],
    category: "Utilities",
    type: "expense",
  },
  {
    words: ["hospital", "pharmacy", "medical", "apollo", "medplus", "doctor", "clinic", "medicine"],
    category: "Healthcare",
    type: "expense",
  },
  { words: ["gym", "cult", "fitness", "yoga"], category: "Fitness", type: "expense" },
  { words: ["school", "college", "fees", "tuition", "course", "udemy", "books"], category: "Education", type: "expense" },
  { words: ["insurance", "lic", "premium"], category: "Insurance", type: "expense" },
  { words: ["salary", "payroll"], category: "Salary", type: "income" },
  { words: ["freelance", "upwork", "fiverr", "client"], category: "Freelance", type: "income" },
  { words: ["interest"], category: "Interest", type: "income" },
  { words: ["dividend"], category: "Dividends", type: "income" },
  { words: ["refund", "reimbursement", "cashback"], category: "Reimbursements", type: "income" },
  { words: ["gift"], category: "Gifts", type: "income" },
];

const isSpendEntry = (t: Transaction) => !t.deleted && (t.type === "expense" || t.type === "income") && t.title.trim() !== "";

/**
 * The category for a payee: the one used most often for that payee (ties → most
 * recent), else a keyword match against the user's own category names, else null.
 */
export function suggestCategory(
  payee: string,
  direction: SpendDirection,
  history: readonly Transaction[],
  categories: readonly Pick<Category, "id" | "name" | "type" | "isArchived">[],
): string | null {
  const key = payeeKey(payee);
  if (!key) return null;
  const usable = new Set(categories.filter((c) => c.type === direction && !c.isArchived).map((c) => c.id));

  const counts = new Map<string, { n: number; last: string }>();
  for (const t of history) {
    if (!isSpendEntry(t) || t.type !== direction || !t.categoryId || !usable.has(t.categoryId)) continue;
    if (payeeKey(t.title) !== key) continue;
    const c = counts.get(t.categoryId) ?? { n: 0, last: "" };
    counts.set(t.categoryId, { n: c.n + 1, last: t.date > c.last ? t.date : c.last });
  }
  const best = [...counts.entries()].sort((a, b) => b[1].n - a[1].n || b[1].last.localeCompare(a[1].last))[0];
  if (best) return best[0];

  const words = new Set(key.split(" "));
  for (const rule of KEYWORDS) {
    if (rule.type !== direction || !rule.words.some((w) => words.has(w) || (w.length >= 5 && key.includes(w)))) continue;
    const match = categories.find((c) => c.type === direction && !c.isArchived && c.name.toLowerCase() === rule.category.toLowerCase());
    if (match) return match.id;
  }
  return null;
}

export interface PayeeSuggestion {
  title: string;
  categoryId: string | null;
  accountId: string;
  paymentMethod: PaymentMethod | null;
  lastAmountMinor: number;
  uses: number;
}

/** Payees used in the last `days` days, most used first (then most recent). */
export function recentPayees(
  history: readonly Transaction[],
  direction: SpendDirection,
  today: IsoDate,
  { days = 120, limit = 30 } = {},
): PayeeSuggestion[] {
  const since = addDays(today, -days);
  const byKey = new Map<string, PayeeSuggestion & { last: string }>();
  for (const t of history) {
    if (!isSpendEntry(t) || t.type !== direction || t.date < since || t.date > today) continue;
    const key = payeeKey(t.title);
    if (!key) continue;
    const prev = byKey.get(key);
    if (!prev || t.date >= prev.last) {
      byKey.set(key, {
        title: t.title.trim(),
        categoryId: t.categoryId,
        accountId: t.accountId,
        paymentMethod: t.paymentMethod,
        lastAmountMinor: t.amountMinor,
        uses: (prev?.uses ?? 0) + 1,
        last: t.date,
      });
    } else {
      prev.uses += 1;
    }
  }
  return [...byKey.values()]
    .sort((a, b) => b.uses - a.uses || b.last.localeCompare(a.last))
    .slice(0, limit)
    .map((p) => ({
      title: p.title,
      categoryId: p.categoryId,
      accountId: p.accountId,
      paymentMethod: p.paymentMethod,
      lastAmountMinor: p.lastAmountMinor,
      uses: p.uses,
    }));
}

export interface RepeatEntry {
  title: string;
  amountMinor: number;
  accountId: string;
  categoryId: string | null;
  paymentMethod: PaymentMethod | null;
  direction: SpendDirection;
}

/** The last `limit` distinct entries (same payee + amount counted once), newest first. */
export function repeatLast(history: readonly Transaction[], today: IsoDate, limit = 5): RepeatEntry[] {
  const seen = new Set<string>();
  const out: RepeatEntry[] = [];
  const newestFirst = [...history]
    .filter((t) => isSpendEntry(t) && t.date <= today && t.source !== "import")
    .sort((a, b) => b.date.localeCompare(a.date) || b.createdAt.localeCompare(a.createdAt));
  for (const t of newestFirst) {
    const key = `${t.type}|${payeeKey(t.title)}|${t.amountMinor}`;
    if (seen.has(key)) continue;
    seen.add(key);
    out.push({
      title: t.title.trim(),
      amountMinor: t.amountMinor,
      accountId: t.accountId,
      categoryId: t.categoryId,
      paymentMethod: t.paymentMethod,
      direction: t.type as SpendDirection,
    });
    if (out.length >= limit) break;
  }
  return out;
}

/** Accounts for the "Paid from" chips: the last used first, then by recent activity. */
export function orderAccounts<T extends { id: string }>(
  accounts: readonly T[],
  history: readonly Transaction[],
  lastUsed: string | null,
): T[] {
  const lastActivity = new Map<string, string>();
  for (const t of history) {
    if (t.deleted) continue;
    const prev = lastActivity.get(t.accountId);
    if (!prev || t.date > prev) lastActivity.set(t.accountId, t.date);
  }
  return [...accounts].sort((a, b) => {
    if (a.id === lastUsed) return -1;
    if (b.id === lastUsed) return 1;
    return (lastActivity.get(b.id) ?? "").localeCompare(lastActivity.get(a.id) ?? "");
  });
}
