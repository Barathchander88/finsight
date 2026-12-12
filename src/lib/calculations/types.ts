/**
 * Plain inputs for the calculation engine. These mirror database rows but carry
 * only what the formulas need, so the engine stays independent of Supabase,
 * React and the AI layer.
 */
import type { IsoDate } from "@/lib/finance/dates";
import type { PayrollFrequency, RecurrenceFrequency, ScheduleConfig } from "@/lib/finance/schedules";

export type AccountNature = "asset" | "liability";

export type AccountType = "savings" | "current" | "cash" | "digital_wallet" | "credit_card" | "other";

export interface AccountInput {
  id: string;
  name: string;
  type: AccountType;
  nature: AccountNature;
  currency: string;
  /**
   * Asset accounts: money held. Liability accounts: amount owed (positive).
   * Minor units.
   */
  openingBalanceMinor: number;
  openingBalanceDate: IsoDate;
  isActive: boolean;
}

export type TransactionType = "income" | "expense" | "transfer" | "refund" | "adjustment";
export type TransactionStatus = "posted" | "pending";

export interface LedgerEntryInput {
  id: string;
  accountId: string;
  type: TransactionType;
  status: TransactionStatus;
  /** Always positive: the size of the movement. */
  amountMinor: number;
  /**
   * Signed effect on the account's balance. For asset accounts, money in is
   * positive. For liability accounts, a purchase (more owed) is positive and a
   * repayment is negative.
   */
  accountDeltaMinor: number;
  date: IsoDate;
  categoryId: string | null;
  deleted?: boolean;
}

export interface HoldingInput {
  id: string;
  name: string;
  investedMinor: number;
  /** null when the user has not entered a valuation. */
  currentValueMinor: number | null;
  valuationDate: IsoDate | null;
}

export interface LiabilityInput {
  id: string;
  name: string;
  outstandingMinor: number;
  /** Set when this debt is the same money as a credit-card account balance. */
  linkedAccountId: string | null;
}

export interface IncomeSourceInput {
  id: string;
  name: string;
  netAmountMinor: number;
  frequency: PayrollFrequency;
  nextExpectedDate: IsoDate | null;
  config: ScheduleConfig;
  isActive: boolean;
}

export interface RecurringRuleInput {
  id: string;
  title: string;
  amountMinor: number;
  direction: "outflow" | "inflow";
  frequency: RecurrenceFrequency;
  nextDueDate: IsoDate;
  endDate: IsoDate | null;
  config: ScheduleConfig;
  isActive: boolean;
}

export interface GoalInput {
  id: string;
  name: string;
  targetMinor: number;
  currentMinor: number;
  targetDate: IsoDate | null;
}
