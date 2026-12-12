/**
 * The workspace: one user's complete set of records plus their preferences.
 *
 * Every module page is rendered from a Workspace, whichever way it was loaded:
 * from Supabase for a signed-in user (services/workspace.ts) or from the
 * fictional sample records for the development preview (lib/dev/demo-data.ts).
 * Pages never compute from anything else, so the preview exercises exactly the
 * code a real account runs.
 */
import type {
  Account,
  AppNotification,
  Budget,
  Category,
  Goal,
  GoalContribution,
  Holding,
  ImportBatch,
  IncomeRecord,
  IncomeSource,
  Liability,
  LiabilityPayment,
  Occurrence,
  RecurringRule,
  Transaction,
} from "@/lib/data/rows";
import type { DateFormatPreference, IsoDate } from "@/lib/finance/dates";
import type { PeriodPreset } from "@/lib/finance/periods";

export interface WorkspaceSettings {
  currency: string;
  locale: string;
  dateFormat: DateFormatPreference;
  timezone: string;
  today: IsoDate;
  fiscalYearStartMonth: number;
  defaultPeriod: Exclude<PeriodPreset, "custom">;
}

export interface WorkspaceAiSettings {
  enabled: boolean;
  consentAt: string | null;
  provider: "anthropic" | "openai";
  retention: "none" | "30_days" | "90_days" | "until_deleted";
}

export interface Workspace {
  mode: "live" | "preview";
  settings: WorkspaceSettings;
  user: { name: string | null; email: string | null };
  ai: WorkspaceAiSettings;
  notificationPrefs: Record<string, unknown>;
  accounts: Account[];
  categories: Category[];
  /** Non-deleted transactions, oldest first. */
  transactions: Transaction[];
  incomeSources: IncomeSource[];
  incomeRecords: IncomeRecord[];
  rules: RecurringRule[];
  occurrences: Occurrence[];
  budgets: Budget[];
  /** Includes archived goals; views filter. */
  goals: Goal[];
  contributions: GoalContribution[];
  liabilities: Liability[];
  liabilityPayments: LiabilityPayment[];
  holdings: Holding[];
  importBatches: ImportBatch[];
  notifications: AppNotification[];
}

/** URL prefix for links inside the app: "" when signed in, "/preview" in the preview. */
export function basePath(mode: Workspace["mode"]): string {
  return mode === "preview" ? "/preview" : "";
}

/** In-app link that stays inside the preview when browsing it. */
export function appHref(mode: Workspace["mode"], href: string): string {
  if (mode !== "preview") return href;
  if (href === "/overview") return "/preview";
  return `/preview${href}`;
}
