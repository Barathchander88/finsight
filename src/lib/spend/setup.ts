/**
 * Everything the quick spend screen needs, prepared on the server from the
 * workspace so the browser gets suggestions, not the whole ledger.
 */
import type { CategoryGroupOption } from "@/components/forms/picker-types";
import type { Category } from "@/lib/data/rows";
import { categoryOptions } from "@/lib/workspace/prefs";
import type { Workspace } from "@/lib/workspace/types";
import { orderAccounts, type PayeeSuggestion, recentPayees, type RepeatEntry, repeatLast } from "./suggest";

export interface SpendSetup {
  today: string;
  currency: string;
  preview: boolean;
  accounts: Array<{ id: string; name: string; type: string; nature: "asset" | "liability"; currency: string }>;
  categories: { expense: CategoryGroupOption[]; income: CategoryGroupOption[] };
  /** For keyword suggestions on new payees. */
  categoryNames: Array<Pick<Category, "id" | "name" | "type" | "isArchived">>;
  payees: { expense: PayeeSuggestion[]; income: PayeeSuggestion[] };
  repeat: RepeatEntry[];
}

export function spendSetup(w: Workspace): SpendSetup {
  const today = w.settings.today;
  const active = w.accounts.filter((a) => a.isActive);
  return {
    today,
    currency: w.settings.currency,
    preview: w.mode === "preview",
    accounts: orderAccounts(active, w.transactions, null).map((a) => ({
      id: a.id,
      name: a.name,
      type: a.type,
      nature: a.nature,
      currency: a.currency,
    })),
    categories: { expense: categoryOptions(w, "expense"), income: categoryOptions(w, "income") },
    categoryNames: w.categories.map((c) => ({ id: c.id, name: c.name, type: c.type, isArchived: c.isArchived })),
    payees: {
      expense: recentPayees(w.transactions, "expense", today, { days: 365, limit: 200 }),
      income: recentPayees(w.transactions, "income", today, { days: 365, limit: 60 }),
    },
    repeat: repeatLast(w.transactions, today, 5),
  };
}
