import {
  ArrowLeftRight,
  Banknote,
  Bot,
  CalendarCheck,
  CalendarClock,
  ChartPie,
  CreditCard,
  FileBarChart,
  Gauge,
  HeartPulse,
  Landmark,
  LayoutDashboard,
  LineChart,
  type LucideIcon,
  PiggyBank,
  Receipt,
  Scale,
  Settings,
  TrendingUp,
} from "lucide-react";

export type ModuleStatus = "live" | "planned";

export interface NavItem {
  href: string;
  label: string;
  icon: LucideIcon;
  status: ModuleStatus;
  /** One line shown on the module's page and in search. */
  summary: string;
  /** What the module will do, in user terms. */
  capabilities?: string[];
  /** The rule users most need to trust, shown on the module page. */
  rule?: string;
  /** Roadmap milestone, for planned modules. */
  milestone?: string;
}

export interface NavGroup {
  label: string | null;
  items: NavItem[];
}

export const NAV_GROUPS: NavGroup[] = [
  {
    label: null,
    items: [
      {
        href: "/overview",
        label: "Overview",
        icon: LayoutDashboard,
        status: "live",
        summary: "Your complete financial snapshot",
      },
    ],
  },
  {
    label: "Money",
    items: [
      {
        href: "/transactions",
        label: "Transactions",
        icon: ArrowLeftRight,
        status: "live",
        summary: "Every rupee in and out, in one ledger",
        capabilities: [
          "Record income, expenses, transfers, refunds and adjustments",
          "Search, filter by date, category and account, and bulk-edit",
          "Pending entries stay separate from posted ones",
          "Import bank statements from CSV with duplicate detection",
        ],
        rule: "A transfer between your own accounts is never counted as income or spending.",
      },
      {
        href: "/income",
        label: "Income",
        icon: Banknote,
        status: "live",
        summary: "Salary, freelance and every other source",
        capabilities: [
          "Track several income sources with their own pay schedules",
          "Compare what arrived with what was expected",
          "Flag delayed salary and partial payments",
          "See income growth and consistency over time",
        ],
        rule: "Expected pay is never counted until you record it as received.",
      },
      {
        href: "/expenses",
        label: "Expenses",
        icon: Receipt,
        status: "live",
        summary: "Where your money goes, by category",
        capabilities: [
          "Spending by category and sub-category",
          "Month-on-month comparisons",
          "Custom categories alongside the defaults",
          "Refunds reduce the category they came from",
        ],
        rule: "Paying a credit-card bill is a transfer: the purchases were already counted.",
      },
      {
        href: "/budgets",
        label: "Budgets",
        icon: Gauge,
        status: "live",
        summary: "Spending limits that warn you early",
        capabilities: [
          "Weekly, monthly, quarterly, yearly or custom budgets",
          "Alerts at 50%, 75%, 90% and 100%, or thresholds you choose",
          "Optional rollover of unspent amounts",
        ],
        rule: "Utilisation = eligible spending ÷ budget × 100.",
      },
      {
        href: "/recurring",
        label: "Bills & recurring",
        icon: CalendarClock,
        status: "live",
        summary: "Rent, bills and subscriptions on a schedule",
        capabilities: ["Upcoming payments in date order", "Mark paid, skip, pause or cancel", "Reminders before each due date"],
        rule: "A scheduled payment is never counted as spent until you mark it paid.",
      },
      {
        href: "/accounts",
        label: "Accounts",
        icon: Landmark,
        status: "live",
        summary: "Bank, cash, wallet and card balances",
        capabilities: [
          "Balances built from opening balance plus every posted entry",
          "Credits, debits and recent activity per account",
          "Auditable balance adjustments",
        ],
        rule: "Balance = opening balance + every posted entry dated after it.",
      },
    ],
  },
  {
    label: "Plan and grow",
    items: [
      {
        href: "/goals",
        label: "Savings goals",
        icon: PiggyBank,
        status: "live",
        summary: "Targets with a monthly plan to reach them",
        capabilities: [
          "Record contributions and withdrawals",
          "Required monthly saving and estimated completion date",
          "Handles achieved and overdue goals",
        ],
        rule: "Moving money into a goal does not change your net worth.",
      },
      {
        href: "/investments",
        label: "Investments",
        icon: TrendingUp,
        status: "live",
        summary: "Portfolio value, allocation and simple return",
        capabilities: [
          "Mutual funds, stocks, ETFs, deposits, gold, bonds and more",
          "Asset allocation and holding-level performance",
          "Valuations you enter, clearly dated",
        ],
        rule: "Return shown is a simple return, not annualised. No live prices are invented.",
      },
      {
        href: "/debts",
        label: "Debts",
        icon: CreditCard,
        status: "live",
        summary: "Loans and cards, and how fast they shrink",
        capabilities: ["Outstanding balance, monthly payments and interest", "Repayment progress by debt", "Upcoming payments"],
        rule: "Principal repaid reduces the debt; only interest and charges are expenses.",
      },
    ],
  },
  {
    label: "Insight",
    items: [
      {
        href: "/reports",
        label: "Reports",
        icon: FileBarChart,
        status: "live",
        summary: "Statements you can download and compare",
        capabilities: [
          "Monthly, annual and financial-year statements (April–March)",
          "Income, expense, savings, budget, investment, debt and net-worth reports",
          "CSV and PDF export with calculation notes",
        ],
        rule: "Every report states its period and when it was generated.",
      },
      {
        href: "/forecast",
        label: "Forecast",
        icon: LineChart,
        status: "live",
        summary: "Cash for the next 7, 30 and 90 days",
        capabilities: [
          "Expected, conservative and optimistic scenarios",
          "What-if changes to income and spending",
          "Emergency-fund coverage",
        ],
        rule: "A forecast is a projection with its assumptions shown, never a fact.",
      },
      {
        href: "/afford",
        label: "Can I afford it?",
        icon: Scale,
        status: "live",
        summary: "Check a purchase against your forecast and safety buffer",
        capabilities: [
          "Yes, wait until a safer date, or not now",
          "Lowest balance in the 30 days after the purchase, with and without it",
          "A savings plan when it doesn't fit yet",
        ],
        rule: "Computed from your records by fixed rules: the same forecast as the Forecast page, never AI.",
      },
      {
        href: "/health",
        label: "Money health",
        icon: HeartPulse,
        status: "live",
        summary: "A 0–100 score with every factor shown",
        capabilities: [
          "Savings rate, emergency cover, debt load, budgets, bills and spending trend",
          "Each factor's points, figure, reason and next step",
          "Factors without enough history are left out, never guessed",
        ],
        rule: "Computed from your records by fixed rules, never AI.",
      },
      {
        href: "/review",
        label: "Monthly review",
        icon: CalendarCheck,
        status: "live",
        summary: "Wins, things to watch and next steps for any past month",
        capabilities: [
          "Income, savings rate and category changes against the month before",
          "Budgets kept or broken, goal progress, unusual bills",
        ],
        rule: "A line appears only when its rule fires; nothing is padded or guessed.",
      },
      {
        href: "/ai-analyst",
        label: "Ask FinSight",
        icon: Bot,
        status: "live",
        summary: "Ask about your money in plain words",
        capabilities: [
          "Answers from fixed rules over your own records, worked out on FinSight's server",
          "Shows how each answer was worked out, with a link to the transactions behind it",
          "Understands typos, follow-ups and words like evlo or kitna",
        ],
        rule: "Ask FinSight never invents figures, moves money or recommends securities, and nothing is sent anywhere.",
      },
    ],
  },
];

export const SETTINGS_ITEM: NavItem = {
  href: "/settings",
  label: "Settings",
  icon: Settings,
  status: "live",
  summary: "Profile, preferences, privacy and security",
};

export const ALL_NAV_ITEMS: NavItem[] = [...NAV_GROUPS.flatMap((g) => g.items), SETTINGS_ITEM];

export function navItemFor(href: string): NavItem | undefined {
  return ALL_NAV_ITEMS.find((item) => item.href === href);
}

/** Mobile bottom bar: four destinations around the add button. */
export const MOBILE_PRIMARY = ["/overview", "/transactions", "/goals", "/settings"] as const;

export const CHART_ICON = ChartPie;
