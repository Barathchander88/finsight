/** Lets the command menu, the mobile add button and empty states open Quick add. */
export const QUICK_ADD_EVENT = "finsight:quick-add";

export const QUICK_ADD_KINDS = [
  { id: "transaction", label: "Transaction", description: "Income, an expense or a refund" },
  { id: "transfer", label: "Transfer", description: "Between your own accounts, including paying a card" },
  { id: "account", label: "Account", description: "Bank, cash, wallet or card with its opening balance" },
  { id: "income", label: "Income source", description: "Salary, freelance or other income and when it arrives" },
  { id: "commitment", label: "Commitment", description: "Rent, bills, family support, loan payments" },
  { id: "goal", label: "Savings goal", description: "A target amount and date" },
] as const;

export type QuickAddKind = (typeof QUICK_ADD_KINDS)[number]["id"];

export function openQuickAdd(kind: QuickAddKind) {
  window.dispatchEvent(new CustomEvent<QuickAddKind>(QUICK_ADD_EVENT, { detail: kind }));
}
