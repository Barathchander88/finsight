/**
 * Database rows → typed domain objects.
 *
 * Rows from the Data API are parsed with Zod rather than cast, so a schema
 * drift or an unexpected value fails loudly instead of reaching a calculation.
 */
import { z } from "zod";
import type {
  AccountInput,
  GoalInput,
  HoldingInput,
  IncomeSourceInput,
  LedgerEntryInput,
  LiabilityInput,
  RecurringRuleInput,
} from "@/lib/calculations/types";
import { type IsoDate, isIsoDate, type DateFormatPreference } from "@/lib/finance/dates";
import type { PeriodPreset } from "@/lib/finance/periods";
import { scheduleConfigSchema, PAYROLL_FREQUENCIES, RECURRENCE_FREQUENCIES } from "@/lib/finance/schedules";

const isoDate = z
  .string()
  .refine(isIsoDate, "Expected a calendar date")
  .transform((v) => v as IsoDate);
const minor = z.number().int().refine(Number.isSafeInteger, "Amount out of range");
const uuid = z.string().uuid();

// ---------------------------------------------------------------------------
// profiles
// ---------------------------------------------------------------------------
const profileRow = z.object({
  id: uuid,
  user_id: uuid,
  full_name: z.string().nullable(),
  email: z.string().nullable(),
  default_currency: z.string(),
  timezone: z.string(),
  fiscal_year_start_month: z.number().int().min(1).max(12),
  date_format: z.enum(["D MMM YYYY", "DD/MM/YYYY", "MM/DD/YYYY", "YYYY-MM-DD"]),
  number_format: z.enum(["en-IN", "en-US", "en-GB"]),
  default_period: z.enum(["this-month", "previous-month", "last-3-months", "last-6-months", "this-year", "financial-year"]),
  theme: z.enum(["light", "dark", "system"]),
  ai_enabled: z.boolean(),
  ai_provider: z.enum(["anthropic", "openai"]),
  ai_data_consent_at: z.string().nullable(),
  ai_retention: z.enum(["none", "30_days", "90_days", "until_deleted"]),
  notification_prefs: z.record(z.string(), z.unknown()),
  onboarding_step: z.number().int().min(1).max(7),
  onboarding_completed_at: z.string().nullable(),
  created_at: z.string(),
});

export interface Profile {
  id: string;
  userId: string;
  fullName: string | null;
  email: string | null;
  defaultCurrency: string;
  timezone: string;
  fiscalYearStartMonth: number;
  dateFormat: DateFormatPreference;
  numberFormat: "en-IN" | "en-US" | "en-GB";
  defaultPeriod: Exclude<PeriodPreset, "custom">;
  theme: "light" | "dark" | "system";
  aiEnabled: boolean;
  aiProvider: "anthropic" | "openai";
  aiDataConsentAt: string | null;
  aiRetention: "none" | "30_days" | "90_days" | "until_deleted";
  notificationPrefs: Record<string, unknown>;
  onboardingStep: number;
  onboardingCompletedAt: string | null;
  createdAt: string;
}

export function profileFromRow(row: unknown): Profile {
  const r = profileRow.parse(row);
  return {
    id: r.id,
    userId: r.user_id,
    fullName: r.full_name,
    email: r.email,
    defaultCurrency: r.default_currency,
    timezone: r.timezone,
    fiscalYearStartMonth: r.fiscal_year_start_month,
    dateFormat: r.date_format,
    numberFormat: r.number_format,
    defaultPeriod: r.default_period,
    theme: r.theme,
    aiEnabled: r.ai_enabled,
    aiProvider: r.ai_provider,
    aiDataConsentAt: r.ai_data_consent_at,
    aiRetention: r.ai_retention,
    notificationPrefs: r.notification_prefs,
    onboardingStep: r.onboarding_step,
    onboardingCompletedAt: r.onboarding_completed_at,
    createdAt: r.created_at,
  };
}

// ---------------------------------------------------------------------------
// financial_accounts
// ---------------------------------------------------------------------------
export const ACCOUNT_TYPES = ["savings", "current", "cash", "digital_wallet", "credit_card", "other"] as const;

const accountRow = z.object({
  id: uuid,
  account_name: z.string(),
  account_type: z.enum(ACCOUNT_TYPES),
  account_nature: z.enum(["asset", "liability"]),
  institution_name: z.string().nullable(),
  currency: z.string(),
  opening_balance_minor: minor,
  opening_balance_date: isoDate,
  credit_limit_minor: minor.nullable(),
  is_active: z.boolean(),
});

export interface Account extends AccountInput {
  institution: string | null;
  creditLimitMinor: number | null;
}

export function accountFromRow(row: unknown): Account {
  const r = accountRow.parse(row);
  return {
    id: r.id,
    name: r.account_name,
    type: r.account_type,
    nature: r.account_nature,
    institution: r.institution_name,
    currency: r.currency,
    openingBalanceMinor: r.opening_balance_minor,
    openingBalanceDate: r.opening_balance_date,
    creditLimitMinor: r.credit_limit_minor,
    isActive: r.is_active,
  };
}

// ---------------------------------------------------------------------------
// transactions
// ---------------------------------------------------------------------------
export const TRANSACTION_TYPES = ["income", "expense", "transfer", "refund", "adjustment"] as const;
export const PAYMENT_METHODS = ["upi", "card", "net_banking", "cash", "cheque", "wallet", "auto_debit", "other"] as const;
export type PaymentMethod = (typeof PAYMENT_METHODS)[number];

const transactionRow = z.object({
  id: uuid,
  account_id: uuid,
  category_id: uuid.nullable(),
  title: z.string().default(""),
  transaction_type: z.enum(TRANSACTION_TYPES),
  status: z.enum(["posted", "pending"]),
  amount_minor: minor,
  account_delta_minor: minor,
  transaction_date: isoDate,
  payment_method: z.enum(PAYMENT_METHODS).nullable().default(null),
  transfer_group_id: uuid.nullable().default(null),
  external_reference: z.string().nullable().default(null),
  notes: z.string().nullable().default(null),
  tags: z.array(z.string()).default([]),
  source: z.enum(["manual", "import", "recurring", "system"]).default("manual"),
  import_batch_id: uuid.nullable().default(null),
  income_source_id: uuid.nullable().default(null),
  liability_id: uuid.nullable().default(null),
  created_at: z.string().default(""),
  deleted_at: z.string().nullable(),
});

export interface Transaction extends LedgerEntryInput {
  title: string;
  paymentMethod: PaymentMethod | null;
  transferGroupId: string | null;
  externalReference: string | null;
  notes: string | null;
  tags: string[];
  source: "manual" | "import" | "recurring" | "system";
  importBatchId: string | null;
  incomeSourceId: string | null;
  liabilityId: string | null;
  createdAt: string;
}

export function transactionFromRow(row: unknown): Transaction {
  const r = transactionRow.parse(row);
  return {
    id: r.id,
    accountId: r.account_id,
    categoryId: r.category_id,
    type: r.transaction_type,
    status: r.status,
    amountMinor: r.amount_minor,
    accountDeltaMinor: r.account_delta_minor,
    date: r.transaction_date,
    deleted: r.deleted_at !== null,
    title: r.title,
    paymentMethod: r.payment_method,
    transferGroupId: r.transfer_group_id,
    externalReference: r.external_reference,
    notes: r.notes,
    tags: r.tags,
    source: r.source,
    importBatchId: r.import_batch_id,
    incomeSourceId: r.income_source_id,
    liabilityId: r.liability_id,
    createdAt: r.created_at,
  };
}

/** Engine-only view of a transaction row. */
export function ledgerEntryFromRow(row: unknown): LedgerEntryInput {
  const t = transactionFromRow(row);
  return {
    id: t.id,
    accountId: t.accountId,
    categoryId: t.categoryId,
    type: t.type,
    status: t.status,
    amountMinor: t.amountMinor,
    accountDeltaMinor: t.accountDeltaMinor,
    date: t.date,
    deleted: t.deleted,
  };
}

// ---------------------------------------------------------------------------
// income_sources
// ---------------------------------------------------------------------------
export const INCOME_TYPES = [
  "salary",
  "freelance",
  "business",
  "rental",
  "interest",
  "dividends",
  "gifts",
  "reimbursements",
  "other",
] as const;

const incomeRow = z.object({
  id: uuid,
  source_name: z.string(),
  income_type: z.enum(INCOME_TYPES),
  amount_basis: z.enum(["take_home", "gross"]),
  gross_amount_minor: minor.nullable(),
  deduction_amount_minor: minor.nullable(),
  net_amount_minor: minor,
  payroll_frequency: z.enum(PAYROLL_FREQUENCIES),
  next_expected_date: isoDate.nullable(),
  schedule_config: scheduleConfigSchema.catch({}),
  default_account_id: uuid.nullable(),
  is_active: z.boolean(),
});

export interface IncomeSource extends IncomeSourceInput {
  incomeType: (typeof INCOME_TYPES)[number];
  grossMinor: number | null;
  deductionsMinor: number | null;
  defaultAccountId: string | null;
}

export function incomeSourceFromRow(row: unknown): IncomeSource {
  const r = incomeRow.parse(row);
  return {
    id: r.id,
    name: r.source_name,
    incomeType: r.income_type,
    netAmountMinor: r.net_amount_minor,
    grossMinor: r.gross_amount_minor,
    deductionsMinor: r.deduction_amount_minor,
    frequency: r.payroll_frequency,
    nextExpectedDate: r.next_expected_date,
    config: r.schedule_config,
    defaultAccountId: r.default_account_id,
    isActive: r.is_active,
  };
}

// ---------------------------------------------------------------------------
// recurring_rules
// ---------------------------------------------------------------------------
export const COMMITMENT_KINDS = [
  "rent",
  "family_support",
  "bills",
  "loan_payment",
  "subscription",
  "insurance",
  "salary",
  "other",
] as const;

const ruleRow = z.object({
  id: uuid,
  title: z.string(),
  commitment_kind: z.enum(COMMITMENT_KINDS),
  amount_minor: minor,
  transaction_type: z.enum(["expense", "income", "transfer"]),
  frequency: z.enum(RECURRENCE_FREQUENCIES),
  interval_config: scheduleConfigSchema.catch({}),
  next_due_date: isoDate,
  end_date: isoDate.nullable(),
  status: z.enum(["active", "paused", "cancelled"]),
  category_id: uuid.nullable().default(null),
  account_id: uuid.nullable().default(null),
  reminder_days_before: z.number().int().default(3),
});

export interface RecurringRule extends RecurringRuleInput {
  kind: (typeof COMMITMENT_KINDS)[number];
  status: "active" | "paused" | "cancelled";
  transactionType: "expense" | "income" | "transfer";
  categoryId: string | null;
  accountId: string | null;
  reminderDays: number;
}

export function recurringRuleFromRow(row: unknown): RecurringRule {
  const r = ruleRow.parse(row);
  return {
    id: r.id,
    title: r.title,
    kind: r.commitment_kind,
    amountMinor: r.amount_minor,
    direction: r.transaction_type === "income" ? "inflow" : "outflow",
    frequency: r.frequency,
    nextDueDate: r.next_due_date,
    endDate: r.end_date,
    config: r.interval_config,
    isActive: r.status === "active",
    status: r.status,
    transactionType: r.transaction_type,
    categoryId: r.category_id,
    accountId: r.account_id,
    reminderDays: r.reminder_days_before,
  };
}

// ---------------------------------------------------------------------------
// savings_goals
// ---------------------------------------------------------------------------
export const GOAL_CATEGORIES = [
  "emergency_fund",
  "travel",
  "electronics",
  "education",
  "vehicle",
  "house",
  "wedding",
  "debt_repayment",
  "custom",
] as const;

const goalRow = z.object({
  id: uuid,
  name: z.string(),
  category: z.enum(GOAL_CATEGORIES),
  target_amount_minor: minor,
  current_amount_minor: minor,
  target_date: isoDate.nullable(),
  priority: z.enum(["high", "medium", "low"]),
  status: z.enum(["active", "achieved", "paused", "archived"]),
  description: z.string().nullable().default(null),
  created_at: z.string().default(""),
});

export interface Goal extends GoalInput {
  category: (typeof GOAL_CATEGORIES)[number];
  priority: "high" | "medium" | "low";
  status: "active" | "achieved" | "paused" | "archived";
  description: string | null;
  createdAt: string;
}

export function goalFromRow(row: unknown): Goal {
  const r = goalRow.parse(row);
  return {
    id: r.id,
    name: r.name,
    category: r.category,
    targetMinor: r.target_amount_minor,
    currentMinor: r.current_amount_minor,
    targetDate: r.target_date,
    priority: r.priority,
    status: r.status,
    description: r.description,
    createdAt: r.created_at,
  };
}

// ---------------------------------------------------------------------------
// investment_holdings and liabilities
// ---------------------------------------------------------------------------
export const ASSET_TYPES = ["mutual_fund", "stock", "etf", "fixed_deposit", "gold", "bond", "crypto", "other"] as const;
export type AssetType = (typeof ASSET_TYPES)[number];

const holdingRow = z.object({
  id: uuid,
  investment_name: z.string(),
  asset_type: z.enum(ASSET_TYPES).default("other"),
  institution: z.string().nullable().default(null),
  investment_date: isoDate.nullable().default(null),
  units: z.union([z.string(), z.number()]).nullable().default(null),
  invested_amount_minor: minor,
  current_value_minor: minor.nullable(),
  valuation_date: isoDate.nullable(),
  notes: z.string().nullable().default(null),
});

export interface Holding extends HoldingInput {
  assetType: AssetType;
  institution: string | null;
  investmentDate: IsoDate | null;
  /** Kept as text: units can have 8 decimal places and are never used in money maths. */
  units: string | null;
  notes: string | null;
}

export function holdingFromRow(row: unknown): Holding {
  const r = holdingRow.parse(row);
  return {
    id: r.id,
    name: r.investment_name,
    assetType: r.asset_type,
    institution: r.institution,
    investmentDate: r.investment_date,
    units: r.units === null ? null : String(r.units),
    investedMinor: r.invested_amount_minor,
    currentValueMinor: r.current_value_minor,
    valuationDate: r.valuation_date,
    notes: r.notes,
  };
}

export const LIABILITY_TYPES = [
  "personal_loan",
  "education_loan",
  "home_loan",
  "vehicle_loan",
  "credit_card",
  "informal_loan",
  "other",
] as const;
export type LiabilityType = (typeof LIABILITY_TYPES)[number];

const liabilityRow = z.object({
  id: uuid,
  name: z.string(),
  lender: z.string().nullable().default(null),
  liability_type: z.enum(LIABILITY_TYPES).default("other"),
  original_principal_minor: minor.nullable().default(null),
  outstanding_balance_minor: minor,
  interest_rate_bp: z.number().int().nullable().default(null),
  monthly_payment_minor: minor.nullable().default(null),
  minimum_due_minor: minor.nullable().default(null),
  next_due_date: isoDate.nullable().default(null),
  start_date: isoDate.nullable().default(null),
  expected_closure_date: isoDate.nullable().default(null),
  linked_account_id: uuid.nullable(),
});

export interface Liability extends LiabilityInput {
  lender: string | null;
  type: LiabilityType;
  originalPrincipalMinor: number | null;
  interestRateBp: number | null;
  monthlyPaymentMinor: number | null;
  minimumDueMinor: number | null;
  nextDueDate: IsoDate | null;
  startDate: IsoDate | null;
  expectedClosureDate: IsoDate | null;
}

export function liabilityFromRow(row: unknown): Liability {
  const r = liabilityRow.parse(row);
  return {
    id: r.id,
    name: r.name,
    lender: r.lender,
    type: r.liability_type,
    originalPrincipalMinor: r.original_principal_minor,
    outstandingMinor: r.outstanding_balance_minor,
    interestRateBp: r.interest_rate_bp,
    monthlyPaymentMinor: r.monthly_payment_minor,
    minimumDueMinor: r.minimum_due_minor,
    nextDueDate: r.next_due_date,
    startDate: r.start_date,
    expectedClosureDate: r.expected_closure_date,
    linkedAccountId: r.linked_account_id,
  };
}

const liabilityPaymentRow = z.object({
  id: uuid,
  liability_id: uuid,
  payment_date: isoDate,
  amount_minor: minor,
  principal_minor: minor,
  interest_minor: minor,
  fees_minor: minor,
  from_account_id: uuid.nullable(),
  notes: z.string().nullable(),
});

export interface LiabilityPayment {
  id: string;
  liabilityId: string;
  date: IsoDate;
  amountMinor: number;
  principalMinor: number;
  interestMinor: number;
  feesMinor: number;
  fromAccountId: string | null;
  notes: string | null;
}

export function liabilityPaymentFromRow(row: unknown): LiabilityPayment {
  const r = liabilityPaymentRow.parse(row);
  return {
    id: r.id,
    liabilityId: r.liability_id,
    date: r.payment_date,
    amountMinor: r.amount_minor,
    principalMinor: r.principal_minor,
    interestMinor: r.interest_minor,
    feesMinor: r.fees_minor,
    fromAccountId: r.from_account_id,
    notes: r.notes,
  };
}

// ---------------------------------------------------------------------------
// categories
// ---------------------------------------------------------------------------
const categoryRow = z.object({
  id: uuid,
  name: z.string(),
  category_type: z.enum(["expense", "income"]),
  parent_category_id: uuid.nullable(),
  colour: z.string().nullable(),
  icon: z.string().nullable(),
  is_default: z.boolean(),
  is_archived: z.boolean(),
});

export interface Category {
  id: string;
  name: string;
  type: "expense" | "income";
  parentId: string | null;
  colour: string | null;
  icon: string | null;
  isDefault: boolean;
  isArchived: boolean;
}

export function categoryFromRow(row: unknown): Category {
  const r = categoryRow.parse(row);
  return {
    id: r.id,
    name: r.name,
    type: r.category_type,
    parentId: r.parent_category_id,
    colour: r.colour,
    icon: r.icon,
    isDefault: r.is_default,
    isArchived: r.is_archived,
  };
}

// ---------------------------------------------------------------------------
// budgets
// ---------------------------------------------------------------------------
export const BUDGET_PERIODS = ["weekly", "monthly", "quarterly", "yearly", "custom"] as const;
export type BudgetPeriod = (typeof BUDGET_PERIODS)[number];

const budgetRow = z.object({
  id: uuid,
  name: z.string(),
  category_id: uuid.nullable(),
  amount_minor: minor,
  period_type: z.enum(BUDGET_PERIODS),
  start_date: isoDate,
  end_date: isoDate.nullable(),
  rollover_enabled: z.boolean(),
  alert_threshold: z.number().int(),
});

export interface Budget {
  id: string;
  name: string;
  /** null = all spending. */
  categoryId: string | null;
  amountMinor: number;
  period: BudgetPeriod;
  startDate: IsoDate;
  endDate: IsoDate | null;
  rollover: boolean;
  alertThresholdPercent: number;
}

export function budgetFromRow(row: unknown): Budget {
  const r = budgetRow.parse(row);
  return {
    id: r.id,
    name: r.name,
    categoryId: r.category_id,
    amountMinor: r.amount_minor,
    period: r.period_type,
    startDate: r.start_date,
    endDate: r.end_date,
    rollover: r.rollover_enabled,
    alertThresholdPercent: r.alert_threshold,
  };
}

// ---------------------------------------------------------------------------
// goal_contributions, income_records, recurring_occurrences, import_batches
// ---------------------------------------------------------------------------
const contributionRow = z.object({
  id: uuid,
  goal_id: uuid,
  amount_minor: minor,
  contribution_date: isoDate,
  source_account_id: uuid.nullable(),
  notes: z.string().nullable(),
});

export interface GoalContribution {
  id: string;
  goalId: string;
  /** Negative = withdrawal. */
  amountMinor: number;
  date: IsoDate;
  sourceAccountId: string | null;
  notes: string | null;
}

export function contributionFromRow(row: unknown): GoalContribution {
  const r = contributionRow.parse(row);
  return {
    id: r.id,
    goalId: r.goal_id,
    amountMinor: r.amount_minor,
    date: r.contribution_date,
    sourceAccountId: r.source_account_id,
    notes: r.notes,
  };
}

export const INCOME_RECORD_STATUSES = ["received", "partially_received", "delayed", "cancelled"] as const;
export type IncomeRecordStatus = (typeof INCOME_RECORD_STATUSES)[number];

const incomeRecordRow = z.object({
  id: uuid,
  income_source_id: uuid,
  expected_date: isoDate,
  expected_amount_minor: minor,
  status: z.enum(INCOME_RECORD_STATUSES),
  received_amount_minor: minor,
  received_date: isoDate.nullable(),
  note: z.string().nullable(),
});

export interface IncomeRecord {
  id: string;
  sourceId: string;
  expectedDate: IsoDate;
  expectedMinor: number;
  status: IncomeRecordStatus;
  receivedMinor: number;
  receivedDate: IsoDate | null;
  note: string | null;
}

export function incomeRecordFromRow(row: unknown): IncomeRecord {
  const r = incomeRecordRow.parse(row);
  return {
    id: r.id,
    sourceId: r.income_source_id,
    expectedDate: r.expected_date,
    expectedMinor: r.expected_amount_minor,
    status: r.status,
    receivedMinor: r.received_amount_minor,
    receivedDate: r.received_date,
    note: r.note,
  };
}

const occurrenceRow = z.object({
  id: uuid,
  recurring_rule_id: uuid,
  scheduled_date: isoDate,
  expected_amount_minor: minor,
  status: z.enum(["scheduled", "confirmed", "skipped"]),
  linked_transaction_id: uuid.nullable(),
});

export interface Occurrence {
  id: string;
  ruleId: string;
  date: IsoDate;
  expectedMinor: number;
  status: "scheduled" | "confirmed" | "skipped";
  transactionId: string | null;
}

export function occurrenceFromRow(row: unknown): Occurrence {
  const r = occurrenceRow.parse(row);
  return {
    id: r.id,
    ruleId: r.recurring_rule_id,
    date: r.scheduled_date,
    expectedMinor: r.expected_amount_minor,
    status: r.status,
    transactionId: r.linked_transaction_id,
  };
}

const importBatchRow = z.object({
  id: uuid,
  filename: z.string(),
  total_rows: z.number().int(),
  successful_rows: z.number().int(),
  rejected_rows: z.number().int(),
  duplicate_rows: z.number().int(),
  status: z.enum(["previewing", "importing", "completed", "failed", "cancelled"]),
  created_at: z.string(),
  completed_at: z.string().nullable(),
});

export interface ImportBatch {
  id: string;
  filename: string;
  totalRows: number;
  successfulRows: number;
  rejectedRows: number;
  duplicateRows: number;
  status: "previewing" | "importing" | "completed" | "failed" | "cancelled";
  createdAt: string;
  completedAt: string | null;
}

export function importBatchFromRow(row: unknown): ImportBatch {
  const r = importBatchRow.parse(row);
  return {
    id: r.id,
    filename: r.filename,
    totalRows: r.total_rows,
    successfulRows: r.successful_rows,
    rejectedRows: r.rejected_rows,
    duplicateRows: r.duplicate_rows,
    status: r.status,
    createdAt: r.created_at,
    completedAt: r.completed_at,
  };
}

// ---------------------------------------------------------------------------
// notifications
// ---------------------------------------------------------------------------
const notificationRow = z.object({
  id: uuid,
  kind: z.string(),
  title: z.string(),
  body: z.string().nullable(),
  link: z.string().nullable(),
  read_at: z.string().nullable(),
  created_at: z.string(),
});

export interface AppNotification {
  id: string;
  kind: string;
  title: string;
  body: string | null;
  link: string | null;
  read: boolean;
  createdAt: string;
}

export function notificationFromRow(row: unknown): AppNotification {
  const r = notificationRow.parse(row);
  return {
    id: r.id,
    kind: r.kind,
    title: r.title,
    body: r.body,
    link: r.link,
    read: r.read_at !== null,
    createdAt: r.created_at,
  };
}
