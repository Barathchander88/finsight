/**
 * Computed observations: short, factual notes drawn from the user's records by
 * fixed rules. They are arithmetic, not AI, and the UI labels them that way.
 * Each states the figures it rests on, and links to where they come from.
 */
import { budgetStatus, type BudgetInput } from "@/lib/calculations/budgets";
import { type CategoryNode, spendingByCategory } from "@/lib/calculations/categories";
import type { EmergencyCoverage } from "@/lib/calculations/forecast";
import type { ExpectedPayment } from "@/lib/calculations/income";
import { periodTotals } from "@/lib/calculations/ledger";
import type { LedgerEntryInput } from "@/lib/calculations/types";
import type { DateRange, IsoDate } from "@/lib/finance/dates";
import { formatDate } from "@/lib/finance/dates";
import { formatMoney } from "@/lib/finance/money";
import { formatBasisPoints, formatRatio, percentChange } from "@/lib/finance/ratio";

export type ObservationTone = "positive" | "attention" | "neutral";

export interface Observation {
  id: string;
  tone: ObservationTone;
  title: string;
  detail: string;
  href: string;
}

export interface ObservationInput {
  today: IsoDate;
  currency: string;
  period: DateRange & { label: string };
  previous: DateRange & { label: string };
  entries: readonly LedgerEntryInput[];
  categories: readonly CategoryNode[];
  budgets: readonly BudgetInput[];
  expectedPay: readonly ExpectedPayment[];
  emergency: EmergencyCoverage | null;
  upcomingBills: { count: number; totalMinor: number; days: number };
}

/** Minimum change worth mentioning: 20% and ₹500. */
const MIN_CHANGE_BP = 2_000;
const MIN_CHANGE_MINOR = 50_000;

export function observations(input: ObservationInput): Observation[] {
  const money = (m: number) => formatMoney(m, input.currency, { trimZeroFraction: true });
  const out: Observation[] = [];

  // Late pay first: it changes everything else this month.
  for (const p of input.expectedPay.filter((x) => x.status === "awaiting" || x.status === "delayed")) {
    out.push({
      id: `pay-${p.sourceId}-${p.date}`,
      tone: "attention",
      title: `${p.sourceName} pay not recorded yet`,
      detail: `${money(p.expectedMinor)} was expected on ${formatDate(p.date)}. Until you record it, it isn't counted as income.`,
      href: "/income",
    });
  }

  // Budgets at or over their threshold.
  for (const b of input.budgets) {
    const s = budgetStatus(b, input.entries, input.categories, input.today);
    if (!s.window || !s.thresholdReached) continue;
    out.push({
      id: `budget-${b.id}`,
      tone: "attention",
      title:
        s.health === "over"
          ? `${b.name} budget is over by ${money(-s.remainingMinor)}`
          : `${b.name} budget is ${formatRatio(s.utilisation, 0)} used`,
      detail: `${money(s.spentMinor)} spent of ${money(s.availableMinor)}, with ${s.daysLeft} day${s.daysLeft === 1 ? "" : "s"} left in the period.`,
      href: "/budgets",
    });
  }

  // Category moves vs the previous period.
  const now = spendingByCategory(input.entries, input.categories, input.period);
  const before = spendingByCategory(input.entries, input.categories, input.previous);
  const prevById = new Map(before.rows.map((r) => [r.categoryId, r.spentMinor]));
  const moves = now.rows
    .map((r) => {
      const prev = prevById.get(r.categoryId) ?? 0;
      return { row: r, prev, diff: r.spentMinor - prev, change: percentChange(r.spentMinor, prev) };
    })
    .filter(
      (m) => m.prev > 0 && Math.abs(m.diff) >= MIN_CHANGE_MINOR && m.change.available && Math.abs(m.change.basisPoints) >= MIN_CHANGE_BP,
    )
    .sort((a, b) => Math.abs(b.diff) - Math.abs(a.diff))
    .slice(0, 2);
  for (const m of moves) {
    const up = m.diff > 0;
    out.push({
      id: `category-${m.row.categoryId}`,
      tone: up ? "attention" : "positive",
      title: `${m.row.name} spending ${up ? "up" : "down"} ${formatBasisPoints(Math.abs(m.change.available ? m.change.basisPoints : 0), 0)} on ${input.previous.label}`,
      detail: `${money(m.row.spentMinor)} in ${input.period.label} against ${money(m.prev)} in ${input.previous.label}.`,
      href: `/transactions?category=${encodeURIComponent(m.row.categoryId)}&from=${input.period.start}&to=${input.period.end}`,
    });
  }

  // Savings rate.
  const t = periodTotals(input.entries, input.period);
  const p = periodTotals(input.entries, input.previous);
  if (t.savingsRate.available && p.savingsRate.available) {
    const pts = t.savingsRate.basisPoints - p.savingsRate.basisPoints;
    if (Math.abs(pts) >= 500) {
      out.push({
        id: "savings-rate",
        tone: pts > 0 ? "positive" : "attention",
        title: `Savings rate ${pts > 0 ? "rose" : "fell"} to ${formatBasisPoints(t.savingsRate.basisPoints, 0)}`,
        detail: `From ${formatBasisPoints(p.savingsRate.basisPoints, 0)} in ${input.previous.label}: ${money(t.netSavingsMinor)} kept of ${money(t.incomeMinor)} earned.`,
        href: "/reports?type=savings",
      });
    }
  }

  // Bills coming up.
  if (input.upcomingBills.count > 0) {
    out.push({
      id: "bills",
      tone: "neutral",
      title: `${input.upcomingBills.count} payment${input.upcomingBills.count === 1 ? "" : "s"} due in the next ${input.upcomingBills.days} days`,
      detail: `${money(input.upcomingBills.totalMinor)} in total. None is counted as spent until you mark it paid.`,
      href: "/recurring",
    });
  }

  // Emergency cover.
  if (input.emergency && input.emergency.monthlyEssentialMinor > 0 && input.emergency.coverage.available) {
    const months = input.emergency.coverage.basisPoints / 10_000;
    out.push({
      id: "emergency",
      tone: months >= 3 ? "positive" : "attention",
      title: `Cash covers ${months.toFixed(1)} months of spending`,
      detail: `${money(input.emergency.liquidMinor)} held against an average of ${money(input.emergency.monthlyEssentialMinor)} spent a month.`,
      href: "/forecast",
    });
  }

  // Pending entries.
  if (t.pendingEntries > 0) {
    out.push({
      id: "pending",
      tone: "neutral",
      title: `${t.pendingEntries} pending transaction${t.pendingEntries === 1 ? "" : "s"} not counted yet`,
      detail: "Pending entries stay out of every total until you mark them posted.",
      href: "/transactions?status=pending",
    });
  }

  return out;
}
