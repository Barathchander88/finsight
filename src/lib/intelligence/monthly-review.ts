/**
 * Monthly review (sections and rules from LifeOps, rebuilt on FinSight's
 * engine). Any complete past month, compared with the month before it:
 *
 *   Wins        money kept; kept more than last month; income up; the biggest
 *               category fall (≥ 20% and ≥ ₹500); budgets kept; money put into goals
 *   Watch       spent more than came in; kept less; income down ≥ 10%; the biggest
 *               category rise (≥ 20% and ≥ ₹500); budgets broken; goal withdrawals;
 *               commitments that cost ≥ 10% (and ≥ ₹100) more than expected
 *   Next month  bring the riser back; spend within income; fix broken budgets;
 *               and, for the month just gone, what is still due and the goal top-ups
 *
 * A line appears only when its rule fires: nothing is padded or guessed. Each
 * line carries its figures and a calculation slip.
 */
import { z } from "zod";
import { budgetStatus } from "@/lib/calculations/budgets";
import { cashPlan } from "@/lib/calculations/cash-plan";
import { spendingByCategory } from "@/lib/calculations/categories";
import { periodTotals } from "@/lib/calculations/ledger";
import {
  addDays,
  dateParts,
  type DateRange,
  endOfMonth,
  formatDayMonth,
  fromMonthIndex,
  inRange,
  type IsoDate,
  monthIndex,
  monthName,
  startOfMonth,
} from "@/lib/finance/dates";
import { sumMinor } from "@/lib/finance/money";
import { formatBasisPoints, formatRatio, percentChange, type Ratio, ratio } from "@/lib/finance/ratio";
import type { CalcSlip } from "@/lib/overview/build-overview";
import { appHref, type Workspace } from "@/lib/workspace/types";
import { goalTopUps } from "./safe-to-spend";
import { COMPUTED_LABEL, fmt, planSetup, postedEntries } from "./shared";

export const REVIEW_MONTHS = 12;
/** A category change worth a line: 20% and ₹500. */
export const CATEGORY_CHANGE_BP = 2_000;
export const CATEGORY_CHANGE_MINOR = 50_000;
/** Income fall worth a line. */
export const INCOME_DROP_BP = 1_000;
/** A commitment that cost at least this much more than expected. */
export const UNUSUAL_BILL_BP = 1_000;
export const UNUSUAL_BILL_MINOR = 10_000;
const MAX_BUDGET_LINES = 3;

export interface ReviewBullet {
  id: string;
  text: string;
  slip: CalcSlip;
  href: string | null;
}

export interface MonthTotals {
  incomeMinor: number;
  expensesMinor: number;
  netMinor: number;
  savingsRate: Ratio;
}

export interface MonthlyReview {
  month: IsoDate;
  label: string;
  range: DateRange;
  previousLabel: string;
  nextLabel: string;
  hasData: boolean;
  previousHasData: boolean;
  totals: MonthTotals;
  previous: MonthTotals | null;
  totalsSlip: CalcSlip;
  wins: ReviewBullet[];
  watch: ReviewBullet[];
  next: ReviewBullet[];
  notes: string[];
}

export interface ReviewMonthOption {
  /** "2026-11" */
  value: string;
  label: string;
}

function longLabel(month: IsoDate): string {
  const { year, month: m } = dateParts(month);
  return `${monthName(m)} ${year}`;
}

function shortLabel(month: IsoDate): string {
  return monthName(dateParts(month).month, "short");
}

/** The last twelve complete months, newest first. */
export function reviewMonthOptions(w: Workspace): ReviewMonthOption[] {
  const current = monthIndex(w.settings.today);
  return Array.from({ length: REVIEW_MONTHS }, (_, i) => {
    const start = fromMonthIndex(current - 1 - i, 1);
    return { value: start.slice(0, 7), label: longLabel(start) };
  });
}

const monthParam = z.string().regex(/^\d{4}-(0[1-9]|1[0-2])$/);

/** ?month=2026-11, if it is one of the offered months; otherwise last month. */
export function reviewMonthFromParams(params: Record<string, string | string[] | undefined>, w: Workspace): IsoDate {
  const raw = Array.isArray(params.month) ? params.month[0] : params.month;
  const options = reviewMonthOptions(w);
  const parsed = monthParam.safeParse(raw);
  const match = parsed.success ? options.find((o) => o.value === parsed.data) : undefined;
  return `${(match ?? options[0]!).value}-01` as IsoDate;
}

function totalsFor(entries: ReturnType<typeof postedEntries>, range: DateRange): MonthTotals & { records: boolean } {
  const t = periodTotals(entries, range);
  return {
    incomeMinor: t.incomeMinor,
    expensesMinor: t.expensesMinor,
    netMinor: t.netSavingsMinor,
    savingsRate: t.savingsRate,
    records: t.incomeMinor > 0 || t.grossExpensesMinor > 0 || t.refundsMinor > 0,
  };
}

function slip(title: string, formula: string, lines: CalcSlip["lines"], basis: string[] = []): CalcSlip {
  return { title, formula, lines, basis: [...basis, COMPUTED_LABEL] };
}

export function monthlyReview(w: Workspace, month: IsoDate): MonthlyReview {
  const { today, currency } = w.settings;
  const money = (m: number) => fmt(m, currency);
  const href = (path: string) => appHref(w.mode, path);
  const live = postedEntries(w);

  const start = startOfMonth(month);
  const range = { start, end: endOfMonth(start) };
  const prevStart = startOfMonth(addDays(start, -1));
  const prevRange = { start: prevStart, end: endOfMonth(prevStart) };
  const nextStart = addDays(range.end, 1);
  const label = longLabel(start);
  const short = shortLabel(start);
  const previousLabel = longLabel(prevStart);
  const prevShort = shortLabel(prevStart);
  const nextLabel = longLabel(nextStart);

  const cur = totalsFor(live, range);
  const prev = totalsFor(live, prevRange);
  const totals: MonthTotals = {
    incomeMinor: cur.incomeMinor,
    expensesMinor: cur.expensesMinor,
    netMinor: cur.netMinor,
    savingsRate: cur.savingsRate,
  };
  const previous: MonthTotals | null = prev.records
    ? { incomeMinor: prev.incomeMinor, expensesMinor: prev.expensesMinor, netMinor: prev.netMinor, savingsRate: prev.savingsRate }
    : null;

  const rateText = formatRatio(cur.savingsRate) ?? "no rate (no income)";
  const totalsSlip = slip(
    `${label} in figures`,
    "Income − spending (after refunds) = kept. Kept ÷ income = savings rate.",
    [
      { op: "", label: "Income", minor: cur.incomeMinor },
      { op: "−", label: "Spending", minor: cur.expensesMinor },
      { op: "=", label: "Kept", minor: cur.netMinor },
      { op: "÷", label: "Income", text: rateText },
    ],
    ["Transfers between your own accounts and pending entries are left out."],
  );

  const notes: string[] = [];
  const wins: ReviewBullet[] = [];
  const watch: ReviewBullet[] = [];
  const next: ReviewBullet[] = [];

  if (!cur.records) {
    notes.push(`No income or spending is recorded for ${label}. Add transactions or import a statement to review it.`);
    return {
      month: start,
      label,
      range,
      previousLabel,
      nextLabel,
      hasData: false,
      previousHasData: prev.records,
      totals,
      previous,
      totalsSlip,
      wins,
      watch,
      next,
      notes,
    };
  }
  if (!prev.records) notes.push(`Nothing is recorded for ${previousLabel}, so there is no month-on-month comparison.`);

  // --- Money kept --------------------------------------------------------
  const keptLines: CalcSlip["lines"] = [
    { op: "", label: `Income, ${short}`, minor: cur.incomeMinor },
    { op: "−", label: `Spending, ${short}`, minor: cur.expensesMinor },
    { op: "=", label: "Kept", minor: cur.netMinor },
  ];
  if (cur.netMinor > 0) {
    wins.push({
      id: "kept",
      text: `You kept ${money(cur.netMinor)} of ${money(cur.incomeMinor)}${cur.savingsRate.available ? ` (${formatBasisPoints(cur.savingsRate.basisPoints)})` : ""}.`,
      slip: slip("Money kept", "Income − spending", [...keptLines, { op: "÷", label: "Income", text: rateText }]),
      href: href("/reports"),
    });
  } else if (cur.netMinor < 0) {
    const over = -cur.netMinor;
    watch.push({
      id: "overspent",
      text: `${money(over)} more went out than came in.`,
      slip: slip("Spent more than came in", "Income − spending", keptLines),
      href: href("/expenses"),
    });
    next.push({
      id: "within-income",
      text: `Keep spending under ${money(cur.incomeMinor)}: about ${money(over)} less than in ${short}.`,
      slip: slip("Spend within income", "Spending − income = the cut needed", [
        { op: "", label: `Spending, ${short}`, minor: cur.expensesMinor },
        { op: "−", label: `Income, ${short}`, minor: cur.incomeMinor },
        { op: "=", label: "Cut needed", minor: over },
      ]),
      href: href("/budgets"),
    });
  }

  if (prev.records) {
    const diff = cur.netMinor - prev.netMinor;
    const lines: CalcSlip["lines"] = [
      { op: "", label: `Kept, ${short}`, minor: cur.netMinor },
      { op: "−", label: `Kept, ${prevShort}`, minor: prev.netMinor },
      { op: "=", label: "Difference", minor: diff },
    ];
    if (diff > 0) {
      wins.push({
        id: "kept-more",
        text: `You kept ${money(diff)} more than in ${prevShort}.`,
        slip: slip("Kept more", "This month's kept − last month's", lines),
        href: href("/reports"),
      });
    } else if (diff < 0) {
      watch.push({
        id: "kept-less",
        text: `You kept ${money(-diff)} less than in ${prevShort}.`,
        slip: slip("Kept less", "This month's kept − last month's", lines),
        href: href("/reports"),
      });
    }

    // Income against last month.
    if (prev.incomeMinor > 0) {
      const change = percentChange(cur.incomeMinor, prev.incomeMinor);
      const bp = change.available ? change.basisPoints : 0;
      const incomeDiff = cur.incomeMinor - prev.incomeMinor;
      const incomeSlip = slip("Income against last month", "(this month − last month) ÷ last month", [
        { op: "", label: `Income, ${short}`, minor: cur.incomeMinor },
        { op: "−", label: `Income, ${prevShort}`, minor: prev.incomeMinor },
        { op: "=", label: "Change", minor: incomeDiff },
        { op: "÷", label: `Income, ${prevShort}`, text: formatBasisPoints(bp, 1, "always") },
      ]);
      if (incomeDiff > 0) {
        wins.push({
          id: "income-up",
          text: `Income rose ${money(incomeDiff)} (${formatBasisPoints(bp, 1, "always")}) on ${prevShort}.`,
          slip: incomeSlip,
          href: href("/income"),
        });
      } else if (bp <= -INCOME_DROP_BP) {
        watch.push({
          id: "income-down",
          text: `Income fell ${money(-incomeDiff)} (${formatBasisPoints(bp)}) on ${prevShort}.`,
          slip: incomeSlip,
          href: href("/income"),
        });
      }
    }

    // Biggest category rise and fall.
    const nowRows = spendingByCategory(live, w.categories, range).rows;
    const beforeRows = spendingByCategory(live, w.categories, prevRange).rows;
    const ids = new Set([...nowRows, ...beforeRows].map((r) => r.categoryId));
    const changes = [...ids].map((id) => {
      const now = nowRows.find((r) => r.categoryId === id);
      const before = beforeRows.find((r) => r.categoryId === id);
      const nowMinor = now?.spentMinor ?? 0;
      const beforeMinor = before?.spentMinor ?? 0;
      const pc = percentChange(nowMinor, beforeMinor);
      return {
        id,
        name: now?.name ?? before?.name ?? "Uncategorised",
        nowMinor,
        beforeMinor,
        diff: nowMinor - beforeMinor,
        bp: pc.available ? pc.basisPoints : null,
      };
    });
    const riser = changes
      .filter((c) => c.beforeMinor > 0 && c.bp !== null && c.bp >= CATEGORY_CHANGE_BP && c.diff >= CATEGORY_CHANGE_MINOR)
      .sort((a, b) => b.diff - a.diff)[0];
    const faller = changes
      .filter((c) => c.beforeMinor > 0 && c.bp !== null && c.bp <= -CATEGORY_CHANGE_BP && -c.diff >= CATEGORY_CHANGE_MINOR)
      .sort((a, b) => a.diff - b.diff)[0];
    const categorySlip = (c: NonNullable<typeof riser>) =>
      slip(
        `${c.name}: ${short} against ${prevShort}`,
        "(this month − last month) ÷ last month",
        [
          { op: "", label: `${c.name}, ${short}`, minor: c.nowMinor },
          { op: "−", label: `${c.name}, ${prevShort}`, minor: c.beforeMinor },
          { op: "=", label: "Change", minor: c.diff },
          { op: "÷", label: `${c.name}, ${prevShort}`, text: formatBasisPoints(c.bp ?? 0, 1, "always") },
        ],
        ["A change is mentioned when it is at least 20% and ₹500."],
      );
    const txHref = (id: string) =>
      href(`/transactions?${new URLSearchParams({ category: id, from: range.start, to: range.end, type: "expense" }).toString()}`);
    if (faller) {
      wins.push({
        id: `category-down-${faller.id}`,
        text: `Spent ${money(-faller.diff)} less on ${faller.name} than in ${prevShort} (${formatBasisPoints(faller.bp ?? 0)}).`,
        slip: categorySlip(faller),
        href: txHref(faller.id),
      });
    }
    if (riser) {
      watch.push({
        id: `category-up-${riser.id}`,
        text: `${riser.name} rose ${money(riser.diff)} on ${prevShort} (${formatBasisPoints(riser.bp ?? 0, 1, "always")}).`,
        slip: categorySlip(riser),
        href: txHref(riser.id),
      });
      next.push({
        id: `category-back-${riser.id}`,
        text: `Bring ${riser.name} back to about ${money(riser.beforeMinor)}, its ${prevShort} level.`,
        slip: categorySlip(riser),
        href: href("/budgets"),
      });
    }
  }

  // --- Budgets ------------------------------------------------------------
  const budgetRows = w.budgets
    .map((b) => ({ b, s: budgetStatus(b, live, w.categories, range.end) }))
    .filter((x) => x.s.window !== null && x.s.window.end >= range.start);
  if (budgetRows.length > 0) {
    const broken = budgetRows.filter((x) => x.s.spentMinor > x.s.availableMinor).sort((a, b) => a.s.remainingMinor - b.s.remainingMinor);
    const kept = budgetRows.length - broken.length;
    const budgetLines: CalcSlip["lines"] = budgetRows.map((x) => ({
      op: "" as const,
      label: `${x.b.name}: ${money(x.s.spentMinor)} of ${money(x.s.availableMinor)}`,
      text: x.s.spentMinor > x.s.availableMinor ? "Over" : "Kept",
      muted: x.s.spentMinor <= x.s.availableMinor,
    }));
    if (kept > 0) {
      wins.push({
        id: "budgets-kept",
        text:
          kept === budgetRows.length ? `Kept all ${kept} budget${kept === 1 ? "" : "s"}.` : `Kept ${kept} of ${budgetRows.length} budgets.`,
        slip: slip("Budgets kept", "Spending in each budget's period against its limit (rolled-over amounts included)", [
          ...budgetLines,
          { op: "=", label: "Kept", text: `${kept} of ${budgetRows.length}` },
        ]),
        href: href("/budgets"),
      });
    }
    for (const x of broken.slice(0, MAX_BUDGET_LINES)) {
      const over = -x.s.remainingMinor;
      const u = ratio(x.s.spentMinor, x.s.availableMinor);
      const overSlip = slip(`${x.b.name} budget`, "Spent − limit = over", [
        { op: "", label: "Spent", minor: x.s.spentMinor },
        { op: "−", label: "Limit", minor: x.s.availableMinor },
        { op: "=", label: "Over by", minor: over },
      ]);
      watch.push({
        id: `budget-over-${x.b.id}`,
        text: `${x.b.name} went over: ${money(x.s.spentMinor)} of ${money(x.s.availableMinor)}${u.available ? ` (${formatBasisPoints(u.basisPoints, 0)})` : ""}.`,
        slip: overSlip,
        href: href("/budgets"),
      });
      next.push({
        id: `budget-plan-${x.b.id}`,
        text: `Plan ${x.b.name} at ${money(x.s.availableMinor)}, or raise the limit to ${money(x.s.spentMinor)} if that is the real cost.`,
        slip: overSlip,
        href: href("/budgets"),
      });
    }
  }

  // --- Goals --------------------------------------------------------------
  const goalName = new Map(w.goals.map((g) => [g.id, g.name]));
  const byGoal = new Map<string, number[]>();
  for (const c of w.contributions) {
    if (!inRange(c.date, range)) continue;
    byGoal.set(c.goalId, [...(byGoal.get(c.goalId) ?? []), c.amountMinor]);
  }
  const deposits = [...byGoal.entries()]
    .map(([id, amounts]) => ({ id, name: goalName.get(id) ?? "A goal", minor: sumMinor(amounts.filter((a) => a > 0)) }))
    .filter((d) => d.minor > 0);
  const withdrawals = [...byGoal.entries()]
    .map(([id, amounts]) => ({ id, name: goalName.get(id) ?? "A goal", minor: -sumMinor(amounts.filter((a) => a < 0)) }))
    .filter((d) => d.minor > 0);
  if (deposits.length > 0) {
    const total = sumMinor(deposits.map((d) => d.minor));
    wins.push({
      id: "goals-in",
      text: `Put ${money(total)} into goals: ${deposits.map((d) => `${d.name} ${money(d.minor)}`).join(", ")}.`,
      slip: slip("Money put into goals", "Sum of contributions dated in the month", [
        ...deposits.map((d) => ({ op: "+" as const, label: d.name, minor: d.minor })),
        { op: "=", label: "Total", minor: total },
      ]),
      href: href("/goals"),
    });
  }
  for (const d of withdrawals) {
    watch.push({
      id: `goal-out-${d.id}`,
      text: `Took ${money(d.minor)} out of ${d.name}.`,
      slip: slip(`${d.name}: withdrawals`, "Sum of withdrawals dated in the month", [{ op: "", label: d.name, minor: d.minor }]),
      href: href("/goals"),
    });
  }

  // --- Unusual bills ------------------------------------------------------
  const txById = new Map(live.map((t) => [t.id, t]));
  const ruleName = new Map(w.rules.map((r) => [r.id, r.title]));
  for (const o of w.occurrences) {
    if (o.status !== "confirmed" || !o.transactionId || !inRange(o.date, range) || o.expectedMinor <= 0) continue;
    const tx = txById.get(o.transactionId);
    if (!tx) continue;
    const diff = tx.amountMinor - o.expectedMinor;
    const r = ratio(diff, o.expectedMinor);
    if (diff < UNUSUAL_BILL_MINOR || !r.available || r.basisPoints < UNUSUAL_BILL_BP) continue;
    const name = ruleName.get(o.ruleId) ?? tx.title;
    watch.push({
      id: `bill-${o.id}`,
      text: `${name} came to ${money(tx.amountMinor)}, ${money(diff)} (${formatBasisPoints(r.basisPoints, 0)}) more than the usual ${money(o.expectedMinor)}.`,
      slip: slip(
        `${name} on ${formatDayMonth(o.date)}`,
        "Paid − expected",
        [
          { op: "", label: "Paid", minor: tx.amountMinor },
          { op: "−", label: "Expected (the commitment's amount)", minor: o.expectedMinor },
          { op: "=", label: "More than usual", minor: diff },
        ],
        ["A bill is flagged when it is at least 10% and ₹100 above the commitment's amount."],
      ),
      href: href("/recurring"),
    });
  }

  // --- Next month: what is still due (only when it is the current month) ---
  if (nextStart === startOfMonth(today)) {
    const setup = planSetup(w);
    const plan = cashPlan({ start: today, end: endOfMonth(today) }, setup.incomeSources, setup.rules);
    const bills = plan.events.filter((e) => e.kind === "commitment");
    if (bills.length > 0) {
      next.push({
        id: "bills-due",
        text: `${bills.length} bill${bills.length === 1 ? "" : "s"} still due in ${shortLabel(nextStart)}: ${money(plan.scheduledOutflowMinor)}.`,
        slip: slip(`Still due in ${nextLabel}`, "Commitments and debt payments scheduled from today to the month end", [
          ...bills.map((b) => ({ op: "+" as const, label: `${b.label}, ${formatDayMonth(b.date)}`, minor: b.amountMinor })),
          { op: "=", label: "Total", minor: plan.scheduledOutflowMinor },
        ]),
        href: href("/recurring"),
      });
    }
    const { topUps } = goalTopUps(w, today);
    if (topUps.length > 0) {
      const total = sumMinor(topUps.map((g) => g.amountMinor));
      next.push({
        id: "goal-top-ups",
        text: `Put ${money(total)} into goals this month to stay on pace: ${topUps.map((g) => `${g.name} ${money(g.amountMinor)}`).join(", ")}.`,
        slip: slip(
          "Goal top-ups this month",
          "Each goal's monthly amount (what is left ÷ months to its date, rounded up) less what is already in",
          [...topUps.map((g) => ({ op: "+" as const, label: g.name, minor: g.amountMinor })), { op: "=", label: "Total", minor: total }],
        ),
        href: href("/goals"),
      });
    }
  }

  return {
    month: start,
    label,
    range,
    previousLabel,
    nextLabel,
    hasData: true,
    previousHasData: prev.records,
    totals,
    previous,
    totalsSlip,
    wins,
    watch,
    next,
    notes,
  };
}
