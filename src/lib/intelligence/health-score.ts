/**
 * Money health score, 0–100 (factor idea from LifeOps, rebuilt on FinSight's
 * engine with integer points and basis-point thresholds).
 *
 * Six factors, each worth a fixed number of points:
 *
 *   savings rate        25  full at keeping ≥ 20% of income (last 3 complete months), none at ≤ 0%
 *   emergency cover     25  full at ≥ 6 months of usual spending held in cash, none at 0
 *   debt load           15  full when EMIs + minimum dues ≤ 10% of monthly income, none at ≥ 40%
 *   budgets kept        15  share of budgets kept within their limit last month
 *   bills covered       10  full when cash ≥ 2 × commitments due in the next 30 days, none at 0
 *   spending trend      10  full when last month ≤ the 3 months before it on average, none at ≥ 30% above
 *
 * Between the two ends points scale in a straight line and are rounded to a
 * whole point. A factor without enough data is shown as "Not enough history
 * yet" and left out of both the points earned and the points possible: the
 * score is never guessed. With fewer than 40 points possible there is no score.
 *
 *   score = points earned ÷ points possible × 100, rounded
 *   bands: 80+ Strong · 60–79 Steady · 40–59 Stretched · below 40 At risk
 */
import { budgetStatus } from "@/lib/calculations/budgets";
import { cashPlan } from "@/lib/calculations/cash-plan";
import { type MonthPoint, monthlySeries } from "@/lib/calculations/cash-flow";
import { spendingByCategory } from "@/lib/calculations/categories";
import { debtSummary } from "@/lib/calculations/debts";
import { accountBalance, periodTotals } from "@/lib/calculations/ledger";
import { addDays, formatDayMonth, type IsoDate, monthName, dateParts, startOfMonth } from "@/lib/finance/dates";
import { sumMinor } from "@/lib/finance/money";
import { ceilDivMinor, formatBasisPoints, percentChange, ratio } from "@/lib/finance/ratio";
import type { CalcSlip, SlipLine } from "@/lib/overview/build-overview";
import { emergencyFor } from "@/lib/views/forecast";
import { appHref, type Workspace } from "@/lib/workspace/types";
import { COMPUTED_LABEL, fmt, formatMonths, planSetup, postedEntries } from "./shared";

export type HealthFactorId = "savings-rate" | "emergency-cover" | "debt-load" | "budgets" | "bills-covered" | "spending-trend";

export const HEALTH_WEIGHTS: Record<HealthFactorId, number> = {
  "savings-rate": 25,
  "emergency-cover": 25,
  "debt-load": 15,
  budgets: 15,
  "bills-covered": 10,
  "spending-trend": 10,
};

/** Below this many points possible, there is no score. */
export const MIN_POSSIBLE_POINTS = 40;

export type HealthBand = "strong" | "steady" | "stretched" | "at-risk";
export const BAND_LABELS: Record<HealthBand, string> = {
  strong: "Strong",
  steady: "Steady",
  stretched: "Stretched",
  "at-risk": "At risk",
};

export const NOT_ENOUGH_HISTORY = "Not enough history yet";

export interface HealthFactor {
  id: HealthFactorId;
  label: string;
  weight: number;
  /** null = not enough data: left out of the score. */
  points: number | null;
  /** The figure the points rest on, in words. */
  figure: string;
  /** One line: why these points. */
  why: string;
  /** One concrete next step. */
  action: string;
  href: string;
  slip: CalcSlip;
}

export interface MoneyHealth {
  score: number | null;
  band: HealthBand | null;
  earned: number;
  possible: number;
  factors: HealthFactor[];
  /** Up to three factors with the most points to gain (scored factors first). */
  top: HealthFactor[];
  /** Why there is no score, when there isn't one. */
  reason: string | null;
  slip: CalcSlip;
}

export function bandFor(score: number): HealthBand {
  if (score >= 80) return "strong";
  if (score >= 60) return "steady";
  if (score >= 40) return "stretched";
  return "at-risk";
}

/**
 * Whole points on a straight line between `zeroAt` (no points) and `fullAt`
 * (all points), clamped at both ends. Works in either direction.
 */
export function linearPoints(weight: number, value: number, zeroAt: number, fullAt: number): number {
  const span = fullAt - zeroAt;
  if (span === 0) return value >= fullAt ? weight : 0;
  const raw = value - zeroAt;
  const clamped = span > 0 ? Math.min(Math.max(raw, 0), span) : Math.max(Math.min(raw, 0), span);
  const points = Math.round((weight * clamped) / span);
  return points === 0 ? 0 : points; // never −0
}

interface Ctx {
  w: Workspace;
  today: IsoDate;
  currency: string;
  live: ReturnType<typeof postedEntries>;
  /** The six complete months before this one, oldest first. */
  months: MonthPoint[];
  href: (path: string) => string;
}

function hasRecords(m: MonthPoint): boolean {
  return m.incomeMinor > 0 || m.expensesMinor !== 0;
}

function span(months: readonly MonthPoint[]): string {
  const first = months[0];
  const last = months.at(-1);
  if (!first || !last) return "";
  return first === last ? first.label : `${first.label}–${last.label}`;
}

function pointsLine(points: number, weight: number): SlipLine {
  return { op: "=", label: "Points", text: `${points} of ${weight}` };
}

function thin(id: HealthFactorId, label: string, ctx: Ctx, path: string, why: string, action: string): HealthFactor {
  return {
    id,
    label,
    weight: HEALTH_WEIGHTS[id],
    points: null,
    figure: NOT_ENOUGH_HISTORY,
    why,
    action,
    href: ctx.href(path),
    slip: {
      title: label,
      formula: "Left out of the score until there is enough data.",
      lines: [{ op: "", label: "Points possible", text: `0 of ${HEALTH_WEIGHTS[id]} (excluded)`, muted: true }],
      basis: [why, COMPUTED_LABEL],
    },
  };
}

// ---------------------------------------------------------------------------
// Factors
// ---------------------------------------------------------------------------

function savingsRate(ctx: Ctx): HealthFactor {
  const id = "savings-rate";
  const label = "Savings rate";
  const weight = HEALTH_WEIGHTS[id];
  const recent = ctx.months.slice(-3).filter(hasRecords);
  if (recent.length < 2) {
    return thin(
      id,
      label,
      ctx,
      "/transactions",
      `Needs two complete months of records; ${recent.length === 0 ? "none" : "one"} so far.`,
      "Record or import this month's income and spending.",
    );
  }
  const income = sumMinor(recent.map((m) => m.incomeMinor));
  const spent = sumMinor(recent.map((m) => m.expensesMinor));
  if (income <= 0) {
    return thin(
      id,
      label,
      ctx,
      "/income",
      `No income is recorded in ${span(recent)}, so there is no rate to work out.`,
      "Record the pay you received.",
    );
  }
  const kept = income - spent;
  const r = ratio(kept, income);
  const bp = r.available ? r.basisPoints : 0;
  const points = linearPoints(weight, bp, 0, 2_000);
  const targetKept = ceilDivMinor(income * 2_000, 10_000);
  const perMonth = ceilDivMinor(targetKept - kept, recent.length);
  return {
    id,
    label,
    weight,
    points,
    figure: `${formatBasisPoints(bp)} of income kept, ${span(recent)}`,
    why:
      bp >= 2_000
        ? "You keep at least 20% of what comes in, which earns full points."
        : bp >= 0
          ? "Full points start at keeping 20% of income; each point below that is a share of the gap."
          : "More went out than came in, which earns no points.",
    action:
      bp >= 2_000
        ? "Move the surplus into a goal on pay day so it stays saved."
        : `Keep about ${fmt(perMonth, ctx.currency)} more each month to reach 20%.`,
    href: ctx.href("/reports"),
    slip: {
      title: label,
      formula: "(income − spending) ÷ income over the last complete months with records. Full points at 20%, none at 0%.",
      lines: [
        { op: "", label: `Income, ${span(recent)}`, minor: income },
        { op: "−", label: "Spending (after refunds)", minor: spent },
        { op: "=", label: "Kept", minor: kept },
        { op: "÷", label: "Income", text: formatBasisPoints(bp) },
        pointsLine(points, weight),
      ],
      basis: [
        `Months used: ${recent.map((m) => m.label).join(", ")}.`,
        "Transfers between your own accounts are not income or spending.",
        COMPUTED_LABEL,
      ],
    },
  };
}

function emergencyCover(ctx: Ctx): HealthFactor {
  const id = "emergency-cover";
  const label = "Emergency cover";
  const weight = HEALTH_WEIGHTS[id];
  if (ctx.w.accounts.length === 0) {
    return thin(
      id,
      label,
      ctx,
      "/accounts",
      "No bank or cash account is set up yet.",
      "Add your bank and cash accounts with today's balances.",
    );
  }
  const e = emergencyFor(ctx.w);
  if (e.monthsUsed < 2 || !e.coverage.available) {
    return thin(
      id,
      label,
      ctx,
      "/transactions",
      `Needs two complete months of spending to know a usual month; ${e.monthsUsed === 0 ? "none" : "one"} so far.`,
      "Keep recording spending: this fills in after two full months.",
    );
  }
  const bp = e.coverage.basisPoints;
  const points = linearPoints(weight, bp, 0, 60_000);
  const perMonth = ceilDivMinor(e.gapMinor, 12);
  return {
    id,
    label,
    weight,
    points,
    figure: `${formatMonths(bp)} months of usual spending held in cash`,
    why: "Full points at 6 months of usual spending, the Forecast page's emergency target.",
    action:
      e.gapMinor > 0
        ? `Put ${fmt(perMonth, ctx.currency)} a month aside for 12 months to reach 6 months (${fmt(e.targetMinor, ctx.currency)}).`
        : "Covered. Money above this can go to goals or investments.",
    href: ctx.href("/forecast"),
    slip: {
      title: label,
      formula: "Cash now ÷ average monthly spending. Full points at 6 months, none at 0.",
      lines: [
        { op: "", label: "Cash in bank, cash and wallet accounts", minor: e.liquidMinor },
        { op: "÷", label: `Usual month (average of ${e.monthsUsed})`, minor: e.monthlyEssentialMinor },
        { op: "=", label: "Months covered", text: formatMonths(bp) },
        pointsLine(points, weight),
      ],
      basis: [`6-month target: ${fmt(e.targetMinor, ctx.currency)}; still to go ${fmt(e.gapMinor, ctx.currency)}.`, COMPUTED_LABEL],
    },
  };
}

function debtLoad(ctx: Ctx): HealthFactor {
  const id = "debt-load";
  const label = "Debt load";
  const weight = HEALTH_WEIGHTS[id];
  const { w, today, currency } = ctx;
  const all = w.transactions.filter((t) => !t.deleted);
  const cardBalances = new Map(w.accounts.filter((a) => a.nature === "liability").map((a) => [a.id, accountBalance(a, all).balanceMinor]));
  const candidates = w.liabilities.filter((l) => l.outstandingMinor > 0 || l.linkedAccountId !== null);
  const summary = candidates.length ? debtSummary(candidates, w.liabilityPayments, cardBalances, today) : null;
  const owing = summary ? summary.rows.filter((r) => r.outstandingMinor > 0) : [];

  if (owing.length === 0) {
    return {
      id,
      label,
      weight,
      points: weight,
      figure: "No debts owing",
      why: "Nothing owed means nothing taken from each month's pay: full points.",
      action: "If you borrow, keep the EMI under 10% of your monthly income.",
      href: ctx.href("/debts"),
      slip: {
        title: label,
        formula: "Monthly debt payments ÷ average monthly income. Full points at 10% or less, none at 40% or more.",
        lines: [{ op: "", label: "Debts with money owing", text: "None" }, pointsLine(weight, weight)],
        basis: ["Only debts you have added on the Debts page are known.", COMPUTED_LABEL],
      },
    };
  }
  const missing = owing.filter((r) => r.monthlyObligationMinor === null);
  if (missing.length > 0) {
    return thin(
      id,
      label,
      ctx,
      "/debts",
      `No EMI or minimum due is entered for ${missing.map((r) => r.name).join(", ")}.`,
      "Add the monthly payment on the Debts page.",
    );
  }
  const incomeMonths = ctx.months.slice(-3).filter((m) => m.incomeMinor > 0);
  if (incomeMonths.length === 0) {
    return thin(id, label, ctx, "/income", "No income is recorded in the last three complete months.", "Record the pay you received.");
  }
  const avgIncome = Math.round(sumMinor(incomeMonths.map((m) => m.incomeMinor)) / incomeMonths.length);
  const obligation = sumMinor(owing.map((r) => r.monthlyObligationMinor ?? 0));
  const r = ratio(obligation, avgIncome);
  const bp = r.available ? r.basisPoints : 0;
  const points = linearPoints(weight, bp, 4_000, 1_000);
  const tenPercent = Math.floor((avgIncome * 1_000) / 10_000);
  const top = summary?.highestRate ?? null;
  return {
    id,
    label,
    weight,
    points,
    figure: `${formatBasisPoints(bp)} of monthly income goes to debt payments`,
    why: "Full points at 10% of income or less; none at 40% or more.",
    action:
      bp > 1_000
        ? top
          ? `Pay extra on ${top.name} first: at ${formatBasisPoints(top.rateBp)} a year it costs the most.`
          : `Bring debt payments under ${fmt(tenPercent, currency)} a month (10% of income).`
        : `Keep any new EMI within ${fmt(Math.max(tenPercent - obligation, 0), currency)} a month to stay under 10%.`,
    href: ctx.href("/debts"),
    slip: {
      title: label,
      formula: "Monthly debt payments (EMI, else minimum due) ÷ average monthly income. Full points at 10%, none at 40%.",
      lines: [
        ...owing.map((d) => ({ op: "+" as const, label: d.name, minor: d.monthlyObligationMinor ?? 0 })),
        { op: "=", label: "Monthly debt payments", minor: obligation },
        { op: "÷", label: `Average monthly income, ${span(incomeMonths)}`, minor: avgIncome },
        { op: "=", label: "Share of income", text: formatBasisPoints(bp) },
        pointsLine(points, weight),
      ],
      basis: ["Credit cards count their minimum due.", COMPUTED_LABEL],
    },
  };
}

function budgetsKept(ctx: Ctx): HealthFactor {
  const id = "budgets";
  const label = "Budgets kept";
  const weight = HEALTH_WEIGHTS[id];
  const { w, currency } = ctx;
  if (w.budgets.length === 0) {
    return thin(id, label, ctx, "/budgets", "No budgets are set yet.", "Set a monthly budget for your biggest spending category.");
  }
  const last = ctx.months.at(-1)!;
  const lastDay = last.range.end;
  if (!hasRecords(last)) {
    return thin(
      id,
      label,
      ctx,
      "/transactions",
      `No records in ${last.label} to check budgets against.`,
      "Record or import last month's spending.",
    );
  }
  const rows = w.budgets.map((b) => ({ b, s: budgetStatus(b, ctx.live, w.categories, lastDay) })).filter((x) => x.s.window !== null);
  if (rows.length === 0) {
    return thin(id, label, ctx, "/budgets", `No budget was running in ${last.label}.`, "Budgets are checked once a full month has passed.");
  }
  const broken = rows.filter((x) => x.s.spentMinor > x.s.availableMinor).sort((a, b) => a.s.remainingMinor - b.s.remainingMinor);
  const kept = rows.length - broken.length;
  const points = Math.round((weight * kept) / rows.length);
  const worst = broken[0];
  const { month } = dateParts(ctx.today);
  return {
    id,
    label,
    weight,
    points,
    figure: `${kept} of ${rows.length} budget${rows.length === 1 ? "" : "s"} kept in ${last.label}`,
    why: "Each budget kept within its limit in the last complete month earns an equal share of the points.",
    action: worst
      ? `${worst.b.name} went over by ${fmt(-worst.s.remainingMinor, currency)}: plan for less there, or raise the limit to ${fmt(worst.s.spentMinor, currency)} if that is the real cost.`
      : `Keep the same limits for ${monthName(month)}.`,
    href: ctx.href("/budgets"),
    slip: {
      title: label,
      formula: "Budgets kept ÷ budgets running, for the period that includes the last day of last month.",
      lines: [
        ...rows.map((x) => ({
          op: "" as const,
          label: `${x.b.name}: ${fmt(x.s.spentMinor, currency)} of ${fmt(x.s.availableMinor, currency)}`,
          text: x.s.spentMinor > x.s.availableMinor ? "Over" : "Kept",
          muted: x.s.spentMinor <= x.s.availableMinor,
        })),
        { op: "=", label: "Kept", text: `${kept} of ${rows.length}` },
        pointsLine(points, weight),
      ],
      basis: ["Rolled-over amounts count as part of the limit.", COMPUTED_LABEL],
    },
  };
}

function billsCovered(ctx: Ctx): HealthFactor {
  const id = "bills-covered";
  const label = "Bills covered";
  const weight = HEALTH_WEIGHTS[id];
  const { w, today, currency } = ctx;
  if (w.accounts.length === 0) {
    return thin(
      id,
      label,
      ctx,
      "/accounts",
      "No bank or cash account is set up yet.",
      "Add your bank and cash accounts with today's balances.",
    );
  }
  const setup = planSetup(w);
  const end = addDays(today, 29);
  const plan = cashPlan({ start: today, end }, setup.incomeSources, setup.rules);
  if (!setup.rules.some((r) => r.isActive)) {
    return thin(
      id,
      label,
      ctx,
      "/recurring",
      "No commitments are set up yet, so upcoming bills are unknown.",
      "Add rent, bills and EMIs as commitments.",
    );
  }
  const bills = plan.scheduledOutflowMinor;
  const cash = setup.startingCashMinor;
  if (bills === 0) {
    return {
      id,
      label,
      weight,
      points: weight,
      figure: "No bills due in the next 30 days",
      why: "Nothing scheduled to pay, so nothing at risk: full points.",
      action: "Check your commitments' next due dates are right.",
      href: ctx.href("/recurring"),
      slip: {
        title: label,
        formula: "Cash now ÷ commitments due in the next 30 days. Full points at 2×, none at 0.",
        lines: [{ op: "", label: `Due ${formatDayMonth(today)} – ${formatDayMonth(end)}`, minor: 0 }, pointsLine(weight, weight)],
        basis: [COMPUTED_LABEL],
      },
    };
  }
  const r = ratio(cash, bills);
  const bp = r.available ? Math.max(r.basisPoints, 0) : 0;
  const points = linearPoints(weight, bp, 0, 20_000);
  return {
    id,
    label,
    weight,
    points,
    figure: `Cash covers the next 30 days' bills ${formatMonths(bp)}×`,
    why: "Full points when cash is at least twice the bills due in the next 30 days, so they are paid even if spending runs high.",
    action:
      bp < 20_000
        ? `Keep ${fmt(bills * 2 - cash, currency)} more in your bank before the bills fall due.`
        : `Covered: ${fmt(bills, currency)} due by ${formatDayMonth(end)}.`,
    href: ctx.href("/recurring"),
    slip: {
      title: label,
      formula: "Cash now ÷ commitments and debt payments due in the next 30 days. Full points at 2×, none at 0.",
      lines: [
        { op: "", label: "Cash in bank, cash and wallet accounts", minor: cash },
        { op: "÷", label: `Due ${formatDayMonth(today)} – ${formatDayMonth(end)}`, minor: bills },
        { op: "=", label: "Times covered", text: `${formatMonths(bp)}×` },
        pointsLine(points, weight),
      ],
      basis: ["Debt payments count when they are not already a commitment.", COMPUTED_LABEL],
    },
  };
}

function spendingTrend(ctx: Ctx): HealthFactor {
  const id = "spending-trend";
  const label = "Spending trend";
  const weight = HEALTH_WEIGHTS[id];
  const { w, today, currency } = ctx;
  const last = ctx.months.at(-1)!;
  const prior = ctx.months.slice(-4, -1).filter((m) => m.expensesMinor > 0);
  if (last.expensesMinor <= 0) {
    return thin(id, label, ctx, "/transactions", `No spending is recorded in ${last.label}.`, "Record or import last month's spending.");
  }
  if (prior.length < 2) {
    return thin(
      id,
      label,
      ctx,
      "/transactions",
      "Needs two earlier months of spending to compare with.",
      "Import older statements to fill in the history.",
    );
  }
  const avg = Math.round(sumMinor(prior.map((m) => m.expensesMinor)) / prior.length);
  const change = percentChange(last.expensesMinor, avg);
  const bp = change.available ? change.basisPoints : 0;
  const points = linearPoints(weight, bp, 3_000, 0);

  let action: string;
  if (bp > 0) {
    const now = spendingByCategory(ctx.live, w.categories, last.range).rows;
    const before = prior.map((m) => spendingByCategory(ctx.live, w.categories, m.range).rows);
    const risers = now
      .map((row) => {
        const avgBefore = Math.round(
          sumMinor(before.map((rows) => rows.find((r) => r.categoryId === row.categoryId)?.spentMinor ?? 0)) / prior.length,
        );
        return { name: row.name, diff: row.spentMinor - avgBefore };
      })
      .filter((x) => x.diff > 0)
      .sort((a, b) => b.diff - a.diff);
    const riser = risers[0];
    action = riser
      ? `Bring spending back to about ${fmt(avg, currency)} a month; ${riser.name} rose the most (+${fmt(riser.diff, currency)}).`
      : `Bring spending back to about ${fmt(avg, currency)} a month.`;
  } else {
    const soFar = periodTotals(ctx.live, { start: startOfMonth(today), end: today }).expensesMinor;
    action = `Hold ${monthName(dateParts(today).month)} near ${fmt(last.expensesMinor, currency)}: ${fmt(soFar, currency)} spent so far.`;
  }
  return {
    id,
    label,
    weight,
    points,
    figure:
      bp === 0
        ? `${last.label} spending matched the ${span(prior)} average`
        : `${last.label} spending ${formatBasisPoints(Math.abs(bp))} ${bp > 0 ? "above" : "below"} the ${span(prior)} average`,
    why: "Full points when last month's spending is at or below the average of the three months before; none at 30% above.",
    action,
    href: ctx.href("/expenses"),
    slip: {
      title: label,
      formula: "Last month's spending against the average of the three months before it. Full points at or below, none at 30% above.",
      lines: [
        { op: "", label: `Spending, ${last.label}`, minor: last.expensesMinor },
        { op: "", label: `Average, ${span(prior)} (${prior.length} months)`, minor: avg },
        { op: "=", label: "Change", text: formatBasisPoints(bp, 1, "always") },
        pointsLine(points, weight),
      ],
      basis: ["Months with no spending recorded are left out of the average.", COMPUTED_LABEL],
    },
  };
}

// ---------------------------------------------------------------------------
// Score
// ---------------------------------------------------------------------------

export function moneyHealth(w: Workspace): MoneyHealth {
  const { today, currency } = w.settings;
  const live = postedEntries(w);
  const lastComplete = addDays(startOfMonth(today), -1);
  const ctx: Ctx = {
    w,
    today,
    currency,
    live,
    months: monthlySeries(live, lastComplete, 6),
    href: (path) => appHref(w.mode, path),
  };
  const factors = [savingsRate(ctx), emergencyCover(ctx), debtLoad(ctx), budgetsKept(ctx), billsCovered(ctx), spendingTrend(ctx)];
  const scored = factors.filter((f) => f.points !== null);
  const earned = sumMinor(scored.map((f) => f.points ?? 0));
  const possible = sumMinor(scored.map((f) => f.weight));
  const enough = possible >= MIN_POSSIBLE_POINTS;
  const score = enough ? Math.round((earned * 100) / possible) : null;
  const band = score === null ? null : bandFor(score);

  const top = [...factors]
    .sort((a, b) => {
      if ((a.points === null) !== (b.points === null)) return a.points === null ? 1 : -1;
      const lostA = a.weight - (a.points ?? 0);
      const lostB = b.weight - (b.points ?? 0);
      return lostB - lostA || b.weight - a.weight;
    })
    .slice(0, 3);

  const lines: SlipLine[] = factors.map((f) =>
    f.points === null
      ? { op: "", label: `${f.label} (not enough data)`, text: `— of ${f.weight}`, muted: true }
      : { op: "+", label: f.label, text: `${f.points} of ${f.weight}` },
  );
  lines.push({ op: "=", label: "Points earned", text: `${earned} of ${possible}` });
  if (score !== null) lines.push({ op: "×", label: "100 ÷ points possible, rounded", text: String(score) });

  const excluded = factors.filter((f) => f.points === null).map((f) => f.label);
  return {
    score,
    band,
    earned,
    possible,
    factors,
    top,
    reason: enough
      ? null
      : `Only ${possible} of 100 points can be measured so far. A score needs at least ${MIN_POSSIBLE_POINTS}: add your accounts and a couple of months of records.`,
    slip: {
      title: "Money health",
      formula: "Points earned ÷ points possible × 100. Factors without enough data are left out of both.",
      lines,
      basis: [
        "Bands: 80 and above Strong, 60–79 Steady, 40–59 Stretched, below 40 At risk.",
        ...(excluded.length ? [`Left out for now: ${excluded.join(", ")}.`] : []),
        `Uses the complete months up to ${formatDayMonth(lastComplete)}. Currency: ${currency}.`,
        COMPUTED_LABEL,
      ],
    },
  };
}
