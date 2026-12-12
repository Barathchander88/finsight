/**
 * Ask FinSight: plain-language questions answered by fixed rules over one
 * user's own records. Deterministic, runs on the server (or over the sample
 * records in the preview), no AI and no network.
 *
 *   question → normalise → names (typo-tolerant) + period + amount → intent
 *            → one calculator from src/lib/calculations or src/lib/views
 *            → answer text, figures, table/chart, working, link, follow-ups
 *
 * Every figure comes from the workspace through the same calculators the pages
 * use; nothing is estimated that a page wouldn't show.
 */
import { buildAnalystContext, type AnalystContext } from "@/lib/ai/context";
import { computedHandlers, type ComputedAnswer } from "@/lib/ai/computed";
import type { AnalystAnswer } from "@/lib/ai/schema";
import { descendantsOf, spendingByCategory, spendingEffect } from "@/lib/calculations/categories";
import { monthlyInterestMinor } from "@/lib/calculations/debts";
import { accountBalance, periodTotals } from "@/lib/calculations/ledger";
import type { Transaction } from "@/lib/data/rows";
import { addMonths, type DateRange, dateParts, formatDate, inRange, type IsoDate, monthName, startOfMonth } from "@/lib/finance/dates";
import { formatMoney, sumMinor } from "@/lib/finance/money";
import { formatBasisPoints, formatRatio, percentChange, ratio } from "@/lib/finance/ratio";
import { merchantKey } from "@/lib/insights/recurring-patterns";
import { debtsView } from "@/lib/views/debts";
import { estimatedCompletion, goalCard } from "@/lib/views/goals";
import { monthlyEquivalentMinor, patternPanel } from "@/lib/views/recurring";
import type { Workspace } from "@/lib/workspace/types";
import {
  type AmountFilter,
  buildVocabulary,
  findEntities,
  firstOf,
  type FoundEntity,
  parseAmountFilter,
  parsePercentBp,
  payeeName,
  type Vocabulary,
} from "./entities";
import type { AnswerChart, AnswerLink, AnswerTable, AssistantContext, Intent } from "./schema";
import { normalise } from "./text";
import { defaultRange, findRanges, lastFullMonths, monthRange, previousRange, stripTimePhrases, type TimeRange } from "./time";

// ---------------------------------------------------------------------------
// Understanding
// ---------------------------------------------------------------------------

const RULES: ReadonlyArray<[Intent, RegExp, number]> = [
  ["help", /\b(what can (you|i) (ask|do|answer)|^help\b|what do you know|how (do|can) i use (this|you)|what questions)\b/, 6],
  ["afford", /\bafford\b|can i (buy|spend|pay for)|is it ok(ay)? to spend|enough (money|cash) (for|to)/, 5],
  ["debt-payoff", /\b(clear|clears|cleared|pay ?off|paid off|payoff|close|closed|finish|repay|debt[- ]free)\b/, 3],
  ["debt-payoff", /\bif i pay\b/, 2],
  ["goal-when", /\b(reach|achieve|hit|complete|get to)\b|how long|when will i (have|reach|get)/, 2],
  ["what-if", /\bwhat if\b|\bif i (cut|reduce|spend less|stop|lower|trim)\b|\b(cut|reduce|lower|trim|decrease)\b.*\bby\b/, 4],
  [
    "trend",
    /\btrend|going (up|down)|increas|decreas|rising|growing|over time|month by month|each month|every month|getting (higher|lower|worse|better)|pattern/,
    4,
  ],
  ["compare", /\bcompare|compared|\bvs\b|versus|than last|difference between|change from|(more|less) than (last|the previous|previous)/, 4],
  ["unusual", /\bunusual|strange|\bodd\b|abnormal|spike|weird|out of the ordinary|than usual|anything (wrong|off)|stand out|stands out/, 5],
  [
    "find",
    /\b(show|list|find|which|see|display)\b.*\b(transactions?|payments?|expenses?|entries|spends|purchases?|orders?|credits?|debits?)\b/,
    3,
  ],
  ["find", /\btransactions?\b|\bpayments? (to|for|at)\b|\bentries\b/, 2],
  ["top", /\b(biggest|largest|top|most|highest|main)\b|where (did|does|is) (my|the) money go/, 3],
  ["subscriptions", /\bsubscriptions?\b|\bott\b/, 4],
  ["bills", /\bbills?\b|upcoming|coming up|due (soon|this|next|in)|\bdues?\b/, 3],
  [
    "pay",
    /\b(when|next|due|expected|late|come|arrive)\b.*\b(salary|pay|paid|income)\b|\b(salary|pay ?day|my pay)\b.*\b(when|due|come|arrive|expected|late)\b|\bpayday\b|when (do|will) i get paid/,
    4,
  ],
  ["budgets", /\bbudgets?\b/, 4],
  ["savings", /saving(s)? rate|how much (did|have|do) i save|net saving|\bsaved\b|how much i saved/, 3],
  ["goals", /\bgoals?\b|saving for|\btarget\b/, 3],
  ["debts", /\bdebts?\b|\bloans?\b|\bemis?\b|\bowe\b|credit card|outstanding/, 2],
  ["outlook", /forecast|in (30|thirty) days|next 30 days|end of (the )?month|run out|will i have|left (at|by) the end/, 4],
  ["cash", /\bcash\b|\bbalance\b|how much (money )?(do i have|is in)|in my (bank|account)/, 3],
  ["investments", /invest|portfolio|mutual funds?|\bstocks?\b|\bsip\b|holdings?/, 3],
  ["income", /\bincome\b|\bearn(ed|ings)?\b|made this month|\breceived\b|\bsalary\b|got paid/, 2],
  ["spend", /\bspent\b|expense|\bcost\b|paid for|pay(ing)? for|how much (on|for|at)|\bspending\b/, 2],
];

const FOLLOW_UP = /^(and|what about|how about|same for|also|then|ok and|okay and|for)\b/;

interface Slots {
  intent: Intent;
  category?: { id: string; name: string };
  merchant?: { id: string; name: string };
  account?: { id: string; name: string };
  goal?: { id: string; name: string };
  debt?: { id: string; name: string };
  incomeSource?: { id: string; name: string };
  range: TimeRange;
  ranges: TimeRange[];
  amount: AmountFilter | null;
  percentBp: number | null;
  metric: "spend" | "income";
  followUp: boolean;
}

export interface Understanding {
  intent: Intent | null;
  scores: Partial<Record<Intent, number>>;
  entities: FoundEntity[];
  ranges: TimeRange[];
  amount: AmountFilter | null;
  percentBp: number | null;
}

export function understand(question: string, w: Workspace, vocab: Vocabulary = buildVocabulary(w)): Understanding & { q: string } {
  const q = normalise(question);
  const scores: Partial<Record<Intent, number>> = {};
  for (const [intent, re, weight] of RULES) if (re.test(q)) scores[intent] = (scores[intent] ?? 0) + weight;
  const entities = findEntities(stripTimePhrases(q), vocab);
  const has = (k: FoundEntity["kind"]) => entities.some((e) => e.kind === k);
  // Names in the question point at the questions that use them.
  if (has("goal")) {
    if (scores["goal-when"]) scores["goal-when"] += 3;
    scores.goals = (scores.goals ?? 0) + 1;
  }
  if (has("debt")) {
    if (scores["debt-payoff"]) scores["debt-payoff"] += 2;
    scores.debts = (scores.debts ?? 0) + 1;
  }
  if (has("category") || has("merchant")) scores.spend = (scores.spend ?? 0) + 1.5;
  if (has("income")) scores.income = (scores.income ?? 0) + 1;
  if (has("account") && /\bbalance\b|how much (is|do i have)/.test(q)) scores.cash = (scores.cash ?? 0) + 2;
  // "goal" + when/how long is about timing, not the list.
  if (scores["goal-when"] && /\bgoals?\b/.test(q)) scores["goal-when"] += 2;
  // "debt" + "if I pay ₹N" is a payoff question.
  if (scores["debt-payoff"] && (has("debt") || /\b(debt|loan|card|emi)\b/.test(q))) scores["debt-payoff"] += 1;
  const ranges = findRanges(q, w.settings.today, w.settings.fiscalYearStartMonth);
  if (scores.spend && ranges.some((r) => r.explicit && r.end < w.settings.today)) scores.spend += 1;
  const amount = parseAmountFilter(q);
  if (amount?.comparison && scores.find) scores.find += 2;
  const percentBp = parsePercentBp(q);
  const ranked = (Object.entries(scores) as Array<[Intent, number]>).sort(
    (a, b) => b[1] - a[1] || RULES.findIndex((r) => r[0] === a[0]) - RULES.findIndex((r) => r[0] === b[0]),
  );
  let intent: Intent | null = ranked[0]?.[0] ?? null;
  if (!intent && (has("category") || has("merchant"))) intent = "spend";
  if (!intent && has("goal")) intent = "goals";
  if (!intent && has("debt")) intent = "debts";
  if (!intent && has("account")) intent = "cash";
  if (!intent && has("income")) intent = "income";
  return { q, intent, scores, entities, ranges, amount, percentBp };
}

function toSlots(u: Understanding & { q: string }, w: Workspace, prev: AssistantContext | null): Slots | null {
  const pick = (k: FoundEntity["kind"]) => {
    const e = firstOf(u.entities, k);
    return e ? { id: k === "merchant" ? (e.key ?? e.id) : e.id, name: e.name } : undefined;
  };
  const named = {
    category: pick("category"),
    merchant: pick("merchant"),
    account: pick("account"),
    goal: pick("goal"),
    debt: pick("debt"),
    incomeSource: pick("income"),
  };
  // A payee named outright beats the category its word also maps to ("Netflix" the payee, not Subscriptions).
  const merchantEntity = firstOf(u.entities, "merchant");
  const categoryEntity = firstOf(u.entities, "category");
  if (named.merchant && named.category && categoryEntity?.viaSynonym && merchantEntity) named.category = undefined;
  else if (named.merchant && named.category && categoryEntity && merchantEntity && categoryEntity.score >= merchantEntity.score)
    named.merchant = undefined;

  const followUp = prev !== null && (FOLLOW_UP.test(u.q) || (u.intent === null && (u.ranges.length > 0 || u.entities.length > 0)));
  let intent = u.intent;
  if (followUp && prev && (!intent || FOLLOW_UP.test(u.q))) {
    // Keep the previous question unless this one clearly asks something else.
    const strongest = intent ? (u.scores[intent] ?? 0) : 0;
    if (!intent || strongest < 3 || intent === "spend" || intent === "income") intent = prev.intent;
  }
  if (!intent) return null;

  const fromPrev = followUp && prev ? prev : null;
  const keepEntities = fromPrev && !named.category && !named.merchant && !named.account && !named.goal && !named.debt;
  const range: TimeRange =
    u.ranges[0] ??
    (fromPrev?.range
      ? { ...fromPrev.range, start: fromPrev.range.start as IsoDate, end: fromPrev.range.end as IsoDate, explicit: true }
      : defaultRange(w.settings.today));
  const metric: Slots["metric"] =
    /\b(income|earn|earned|earnings|received|salary)\b/.test(u.q) || named.incomeSource ? "income" : (fromPrev?.metric ?? "spend");
  return {
    intent,
    category: named.category ?? (keepEntities ? fromPrev?.category : undefined),
    merchant: named.merchant ?? (keepEntities ? fromPrev?.merchant : undefined),
    account: named.account ?? (keepEntities ? fromPrev?.account : undefined),
    goal: named.goal ?? (fromPrev && !named.goal ? fromPrev.goal : undefined),
    debt: named.debt ?? (fromPrev && !named.debt ? fromPrev.debt : undefined),
    incomeSource: named.incomeSource,
    range,
    ranges: u.ranges,
    amount: u.amount,
    percentBp: u.percentBp,
    metric,
    followUp,
  };
}

// ---------------------------------------------------------------------------
// Answer building
// ---------------------------------------------------------------------------

interface Draft {
  text: string;
  figures?: Array<[string, string]>;
  caveats?: string[];
  followUps?: string[];
  table?: AnswerTable;
  chart?: AnswerChart;
  slip?: string[];
  link?: AnswerLink;
  matched?: boolean;
}

const COUNTED = "Counted: posted expenses minus refunds. Transfers, adjustments and pending entries are left out.";
const COUNTED_INCOME = "Counted: posted income. Transfers and pending entries are left out.";
const NOT_ADVICE = "This is arithmetic on your own records, not financial advice.";

class Ctx {
  readonly money: (minor: number) => string;
  readonly entries: Transaction[];
  private analyst: AnalystContext | null = null;
  constructor(readonly w: Workspace) {
    this.money = (minor) => formatMoney(minor, w.settings.currency, { locale: w.settings.locale, trimZeroFraction: true });
    this.entries = w.transactions.filter((t) => !t.deleted);
  }
  get today(): IsoDate {
    return this.w.settings.today;
  }
  analystContext(): AnalystContext {
    this.analyst ??= buildAnalystContext(this.w);
    return this.analyst;
  }
}

function slipRange(r: DateRange): string {
  return `Period: ${formatDate(r.start)} – ${formatDate(r.end)}`;
}

function countWord(n: number, one: string, many = `${one}s`): string {
  return `${n} ${n === 1 ? one : many}`;
}

function shortMonth(start: IsoDate): string {
  const { year, month } = dateParts(start);
  return `${monthName(month, "short")} ${String(year).slice(-2)}`;
}

function matchesMerchant(t: Transaction, key: string): boolean {
  const tk = merchantKey(t.title);
  if (!tk) return false;
  if (tk === key) return true;
  const have = new Set(tk.split(" "));
  return key.split(" ").every((word) => have.has(word));
}

interface Filter {
  categoryIds: Set<string> | null;
  merchant: string | null;
  accountId: string | null;
  incomeSourceId: string | null;
  name: string | null;
}

function filterOf(c: Ctx, s: Slots): Filter {
  const categoryIds = s.category ? descendantsOf(s.category.id, c.w.categories) : null;
  const name = s.merchant?.name ?? s.category?.name ?? s.incomeSource?.name ?? s.account?.name ?? null;
  return {
    categoryIds,
    merchant: s.merchant?.id ?? null,
    accountId: s.account?.id ?? null,
    incomeSourceId: s.incomeSource?.id ?? null,
    name,
  };
}

function matches(t: Transaction, f: Filter): boolean {
  if (f.categoryIds && (!t.categoryId || !f.categoryIds.has(t.categoryId))) return false;
  if (f.merchant && !matchesMerchant(t, f.merchant)) return false;
  if (f.accountId && t.accountId !== f.accountId) return false;
  if (f.incomeSourceId && t.incomeSourceId !== f.incomeSourceId) return false;
  return true;
}

function spendIn(c: Ctx, f: Filter, r: DateRange): { minor: number; count: number } {
  const amounts: number[] = [];
  for (const t of c.entries) {
    if (!inRange(t.date, r) || !matches(t, f)) continue;
    const effect = spendingEffect(t);
    if (effect !== 0) amounts.push(effect);
  }
  return { minor: sumMinor(amounts), count: amounts.length };
}

function incomeIn(c: Ctx, f: Filter, r: DateRange): { minor: number; count: number } {
  const amounts = c.entries
    .filter((t) => t.type === "income" && t.status === "posted" && inRange(t.date, r) && matches(t, f))
    .map((t) => t.amountMinor);
  return { minor: sumMinor(amounts), count: amounts.length };
}

function totalFor(c: Ctx, s: Slots, f: Filter, r: DateRange) {
  return s.metric === "income" ? incomeIn(c, f, r) : spendIn(c, f, r);
}

function transactionsLink(
  s: Slots,
  f: Filter,
  r: DateRange,
  type: "expense" | "income" | null = s.metric === "income" ? "income" : "expense",
): AnswerLink {
  const p = new URLSearchParams();
  if (type) p.set("type", type);
  if (s.category) p.set("category", s.category.id);
  if (f.merchant) p.set("q", f.merchant.split(" ")[0]!);
  if (f.accountId) p.set("account", f.accountId);
  p.set("from", r.start);
  p.set("to", r.end);
  return { href: `/transactions?${p.toString()}`, label: "Open in Transactions" };
}

function changeText(c: Ctx, now: number, before: number, beforeLabel: string): string {
  if (before === 0 && now === 0) return "";
  if (before === 0) return ` Nothing was recorded in ${beforeLabel}.`;
  const diff = now - before;
  const change = percentChange(now, before);
  const pct = change.available ? formatBasisPoints(Math.abs(change.basisPoints), 0) : null;
  if (diff === 0) return ` Exactly the same as ${beforeLabel}.`;
  return ` That's ${c.money(Math.abs(diff))}${pct ? ` (${pct})` : ""} ${diff > 0 ? "more" : "less"} than ${beforeLabel} (${c.money(before)}).`;
}

function rangeIsCurrent(c: Ctx, r: DateRange): boolean {
  return r.start <= c.today && r.end >= c.today;
}

// ---------------------------------------------------------------------------
// Intents
// ---------------------------------------------------------------------------

function spend(c: Ctx, s: Slots): Draft {
  const f = filterOf(c, s);
  const r = s.range;
  const now = totalFor(c, s, f, r);
  const income = s.metric === "income";
  const what = f.name ?? (income ? "income" : "everything");
  const soFar = rangeIsCurrent(c, r) && r.end > c.today ? " so far" : "";
  const prev = previousRange(r);
  const before = totalFor(c, s, f, prev);

  // What it was made of: sub-categories, else payees.
  const parts = new Map<string, number>();
  for (const t of c.entries) {
    if (!inRange(t.date, r) || !matches(t, f)) continue;
    const effect = income ? (t.type === "income" && t.status === "posted" ? t.amountMinor : 0) : spendingEffect(t);
    if (effect === 0) continue;
    const childName =
      s.category && t.categoryId && t.categoryId !== s.category.id ? c.w.categories.find((x) => x.id === t.categoryId)?.name : undefined;
    const label =
      !s.category && !s.merchant
        ? (c.w.categories.find((x) => x.id === t.categoryId)?.name ?? "Uncategorised")
        : (childName ?? payeeName(t.title));
    parts.set(label, (parts.get(label) ?? 0) + effect);
  }
  const top = [...parts.entries()].sort((a, b) => b[1] - a[1]).slice(0, 6);

  const verb = income ? "received" : "spent";
  const text =
    now.count === 0
      ? `No ${income ? "income" : "spending"} ${f.name ? `${income ? "from" : "on"} ${f.name} ` : ""}was recorded in ${r.label}.`
      : `You ${verb} ${c.money(now.minor)}${f.name ? ` ${income ? "from" : "on"} ${f.name}` : ""} in ${r.label}${soFar}, across ${countWord(now.count, "entry", "entries")}.${changeText(c, now.minor, before.minor, prev.label)}`;
  const name = f.name ?? (income ? "income" : "spending");
  return {
    text,
    figures: [
      [`${what} · ${r.label}`, c.money(now.minor)],
      [`${what} · ${prev.label}`, c.money(before.minor)],
    ],
    table:
      top.length > 1
        ? {
            columns: [s.category ? "Part" : s.merchant ? "Payee" : income ? "Source" : "Category", "Amount", "Share"],
            rows: top.map(([label, minor]) => [titleCase(label), c.money(minor), formatRatio(ratio(minor, now.minor), 0) ?? "—"]),
            numeric: [1, 2],
          }
        : undefined,
    slip: [
      slipRange(r),
      income ? COUNTED_INCOME : COUNTED,
      `${countWord(now.count, "entry", "entries")} matched${f.name ? ` “${f.name}”` : ""}.`,
      `Compared with ${prev.label}: ${c.money(before.minor)}.`,
    ],
    link: transactionsLink(s, f, r),
    followUps: [
      income ? "Is my income going up?" : `Is my ${name.toLowerCase()} spending going up?`.replace("spending spending", "spending"),
      f.name ? `Show my ${f.name} payments in ${r.label}` : `What is my biggest spending category in ${r.label}?`,
      "and last month?",
    ],
  };
}

function titleCase(s: string): string {
  return s.length > 0 && s === s.toLowerCase() ? s.replace(/\b[a-z]/g, (ch) => ch.toUpperCase()) : s;
}

function savings(c: Ctx, s: Slots): Draft {
  const r = s.range;
  const t = periodTotals(c.entries, r);
  const rate = formatRatio(t.savingsRate, 1);
  const prev = previousRange(r);
  const p = periodTotals(c.entries, prev);
  const prevRate = formatRatio(p.savingsRate, 1);
  return {
    text:
      t.incomeMinor === 0
        ? `No income is recorded for ${r.label}, so there's no savings rate. You spent ${c.money(t.expensesMinor)}.`
        : `In ${r.label} you earned ${c.money(t.incomeMinor)} and spent ${c.money(t.expensesMinor)}, so you saved ${c.money(t.netSavingsMinor)}: a savings rate of ${rate}.${prevRate ? ` In ${prev.label} it was ${prevRate}.` : ""}`,
    figures: [
      ["Income", c.money(t.incomeMinor)],
      ["Spending", c.money(t.expensesMinor)],
      ["Saved", c.money(t.netSavingsMinor)],
      ["Savings rate", rate ?? "—"],
    ],
    slip: [slipRange(r), "Savings rate = (income − spending) ÷ income.", COUNTED],
    link: { href: "/reports", label: "Open Reports" },
    followUps: ["Compare this month with last month", "What is my biggest spending category?"],
  };
}

function compare(c: Ctx, s: Slots): Draft {
  let [a, b] = s.ranges;
  if (!a) {
    b = defaultRange(c.today);
    a = previousRange(b);
  } else if (!b) {
    b = a;
    a = previousRange(b);
  }
  if (a.start > b.start) [a, b] = [b, a];
  const f = filterOf(c, s);
  const older = totalFor(c, s, f, a);
  const newer = totalFor(c, s, f, b);
  const what = f.name ?? (s.metric === "income" ? "Income" : "Spending");
  const diff = newer.minor - older.minor;
  const pct = formatRatio(percentChange(newer.minor, older.minor), 0, "always");
  return {
    text: `${what}: ${c.money(newer.minor)} in ${b.label} against ${c.money(older.minor)} in ${a.label}. ${
      diff === 0 ? "No change." : `That's ${c.money(Math.abs(diff))} ${diff > 0 ? "more" : "less"}${pct ? ` (${pct})` : ""}.`
    }${rangeIsCurrent(c, b) && b.end > c.today ? ` ${b.label} isn't over yet.` : ""}`,
    figures: [
      [`${what} · ${a.label}`, c.money(older.minor)],
      [`${what} · ${b.label}`, c.money(newer.minor)],
      ["Difference", c.money(diff)],
    ],
    chart: {
      title: `${what} by period`,
      summary: `${what}: ${a.label} ${c.money(older.minor)}, ${b.label} ${c.money(newer.minor)}.`,
      seriesLabel: what,
      points: [
        { label: a.wholeMonth ? shortMonth(a.start) : a.label.slice(0, 40), minor: older.minor },
        { label: b.wholeMonth ? shortMonth(b.start) : b.label.slice(0, 40), minor: newer.minor },
      ],
    },
    slip: [
      `${a.label}: ${formatDate(a.start)} – ${formatDate(a.end)}`,
      `${b.label}: ${formatDate(b.start)} – ${formatDate(b.end)}`,
      s.metric === "income" ? COUNTED_INCOME : COUNTED,
      "Change = (newer − older) ÷ older.",
    ],
    link: transactionsLink(s, f, { start: a.start, end: b.end }),
    followUps: [`Is my ${what.toLowerCase()} going up?`, "Anything unusual this month?"],
  };
}

function trend(c: Ctx, s: Slots, months = trendMonths(s)): Draft {
  const f = filterOf(c, s);
  const list = lastFullMonths(c.today, months);
  const values = list.map((m) => totalFor(c, s, f, m).minor);
  const what = f.name ?? (s.metric === "income" ? "Income" : "Spending");
  const half = Math.floor(months / 2);
  const early = values.slice(0, half);
  const late = values.slice(months - half);
  const avg = (xs: number[]) => (xs.length ? Math.round(sumMinor(xs) / xs.length) : 0);
  const earlyAvg = avg(early);
  const lateAvg = avg(late);
  const change = percentChange(lateAvg, earlyAvg);
  const bp = change.available ? change.basisPoints : null;
  const direction = bp === null ? (lateAvg > 0 ? "up" : "flat") : Math.abs(bp) < 500 ? "flat" : bp > 0 ? "up" : "down";
  const verdict =
    direction === "flat"
      ? "about flat"
      : `going ${direction}${bp !== null ? `: the last ${half} months averaged ${c.money(lateAvg)} a month, ${formatBasisPoints(Math.abs(bp), 0)} ${direction === "up" ? "higher" : "lower"} than the ${half} before (${c.money(earlyAvg)})` : ""}`;
  const thisMonth = totalFor(c, s, f, defaultRange(c.today));
  return {
    text: `${what} over the last ${months} full months is ${verdict}. Month by month: ${list.map((m, i) => `${shortMonth(m.start)} ${c.money(values[i]!)}`).join(", ")}. This month so far: ${c.money(thisMonth.minor)}.`,
    figures: [
      [`Average, last ${half} months`, c.money(lateAvg)],
      [`Average, ${half} months before`, c.money(earlyAvg)],
      ["This month so far", c.money(thisMonth.minor)],
    ],
    chart: {
      title: `${what} by month`,
      summary: `${what} for the last ${months} full months, ${direction}.`,
      seriesLabel: what,
      points: list.map((m, i) => ({ label: shortMonth(m.start), minor: values[i]! })),
    },
    slip: [
      `Months: ${list[0]!.label} to ${list[list.length - 1]!.label} (this month is left out because it isn't over).`,
      `Trend = average of the last ${half} months against the ${half} before; under 5% either way counts as flat.`,
      s.metric === "income" ? COUNTED_INCOME : COUNTED,
    ],
    link: transactionsLink(s, f, { start: list[0]!.start, end: list[list.length - 1]!.end }),
    followUps: [`Compare this month with last month`, "Anything unusual this month?"],
  };
}

function trendMonths(s: Slots): number {
  const m = /the last (\d+) months/.exec(s.range.label);
  const n = m ? Number(m[1]) : 6;
  return Math.min(Math.max(n, 2), 12);
}

const MERCHANT_WORDS = /\b(merchants?|shops?|stores?|payees?|who|apps?|places?|brands?|companies)\b/;

function top(c: Ctx, s: Slots, q: string): Draft {
  const r = s.range;
  if (MERCHANT_WORDS.test(q) || s.category) {
    const f = filterOf(c, { ...s, merchant: undefined });
    const by = new Map<string, { minor: number; title: string; count: number }>();
    for (const t of c.entries) {
      if (!inRange(t.date, r) || !matches(t, f)) continue;
      const e = spendingEffect(t);
      if (e === 0) continue;
      const key = merchantKey(t.title) || t.title.toLowerCase();
      const cur = by.get(key) ?? { minor: 0, title: payeeName(t.title), count: 0 };
      by.set(key, { minor: cur.minor + e, title: cur.title, count: cur.count + 1 });
    }
    const rows = [...by.values()].sort((a, b) => b.minor - a.minor).slice(0, 5);
    const total = sumMinor([...by.values()].map((x) => x.minor));
    if (rows.length === 0)
      return { text: `No spending${f.name ? ` on ${f.name}` : ""} was recorded in ${r.label}.`, slip: [slipRange(r), COUNTED] };
    return {
      text: `Where your money went${f.name ? ` on ${f.name}` : ""} in ${r.label}: ${rows.map((x) => `${x.title} ${c.money(x.minor)}`).join(", ")}.`,
      figures: rows.map((x): [string, string] => [x.title, c.money(x.minor)]),
      table: {
        columns: ["Payee", "Amount", "Payments", "Share"],
        rows: rows.map((x) => [x.title, c.money(x.minor), String(x.count), formatRatio(ratio(x.minor, total), 0) ?? "—"]),
        numeric: [1, 2, 3],
      },
      slip: [slipRange(r), "Payees are grouped by the cleaned payee name in each description.", COUNTED],
      link: transactionsLink(s, f, r),
      followUps: ["Anything unusual this month?", `Show my ${rows[0]!.title} payments in the last 3 months`],
    };
  }
  const b = spendingByCategory(c.entries, c.w.categories, r);
  const rows = b.rows.filter((x) => x.spentMinor > 0).slice(0, 5);
  if (rows.length === 0) return { text: `No spending was recorded in ${r.label}.`, slip: [slipRange(r), COUNTED] };
  const first = rows[0]!;
  return {
    text: `Your biggest spending category in ${r.label} was ${first.name}: ${c.money(first.spentMinor)}${formatRatio(first.share, 0) ? `, ${formatRatio(first.share, 0)} of the ${c.money(b.totalMinor)} you spent` : ""}.${first.children[0] ? ` Most of it went on ${first.children[0].name} (${c.money(first.children[0].spentMinor)}).` : ""}`,
    figures: rows.map((x): [string, string] => [x.name, c.money(x.spentMinor)]),
    table: {
      columns: ["Category", "Amount", "Share"],
      rows: rows.map((x) => [x.name, c.money(x.spentMinor), formatRatio(x.share, 0) ?? "—"]),
      numeric: [1, 2],
    },
    slip: [slipRange(r), "Sub-categories are added into their main category.", COUNTED],
    link: { href: `/expenses`, label: "Open Expenses" },
    followUps: [`Is my ${first.name.toLowerCase()} spending going up?`, `Which shops did I spend most at in ${r.label}?`],
  };
}

const UNUSUAL_RATIO_BP = 15_000; // 1.5×
const UNUSUAL_MIN_EXTRA = 50_000; // ₹500
const ODD_PAYMENT_RATIO = 2;
const ODD_PAYMENT_MIN = 100_000; // ₹1,000

function median(xs: number[]): number {
  if (xs.length === 0) return 0;
  const s = [...xs].sort((a, b) => a - b);
  const mid = Math.floor(s.length / 2);
  return s.length % 2 ? s[mid]! : Math.round((s[mid - 1]! + s[mid]!) / 2);
}

function unusual(c: Ctx, s: Slots): Draft {
  const r = s.range;
  // The usual month: the 3 whole months before the period asked about.
  const baseMonths = lastFullMonths(startOfMonth(r.start), 3);
  const flagged: Array<{ label: string; now: number; usual: number; why: string }> = [];

  const nowBy = spendingByCategory(c.entries, c.w.categories, r);
  const baseBy = baseMonths.map((m) => spendingByCategory(c.entries, c.w.categories, m));
  for (const row of nowBy.rows) {
    const usual = median(baseBy.map((b) => b.rows.find((x) => x.categoryId === row.categoryId)?.spentMinor ?? 0));
    if (usual > 0 && row.spentMinor * 10_000 >= usual * UNUSUAL_RATIO_BP && row.spentMinor - usual >= UNUSUAL_MIN_EXTRA) {
      flagged.push({
        label: row.name,
        now: row.spentMinor,
        usual,
        why: `${formatBasisPoints(Math.round((row.spentMinor * 10_000) / usual) - 10_000, 0)} above its usual month`,
      });
    }
  }

  // Single payments far above that payee's usual amount.
  const history = c.entries.filter(
    (t) => t.type === "expense" && t.status === "posted" && t.date < r.start && t.date >= addMonths(r.start, -6),
  );
  for (const t of c.entries) {
    if (t.type !== "expense" || t.status !== "posted" || !inRange(t.date, r)) continue;
    const key = merchantKey(t.title);
    if (!key) continue;
    const past = history.filter((h) => merchantKey(h.title) === key).map((h) => h.amountMinor);
    if (past.length < 3) continue;
    const usual = median(past);
    if (t.amountMinor >= usual * ODD_PAYMENT_RATIO && t.amountMinor - usual >= ODD_PAYMENT_MIN)
      flagged.push({
        label: `${t.title} on ${formatDate(t.date)}`,
        now: t.amountMinor,
        usual,
        why: "a single payment over twice the usual",
      });
  }

  const list = flagged.sort((a, b) => b.now - b.usual - (a.now - a.usual)).slice(0, 5);
  const rules = [
    slipRange(r),
    `Usual = the median of ${baseMonths.map((m) => m.label).join(", ")}.`,
    "A category is flagged at 1.5× its usual month and at least ₹500 more.",
    "A single payment is flagged at 2× that payee's usual amount (3+ past payments) and at least ₹1,000 more.",
  ];
  if (list.length === 0)
    return {
      text: `Nothing stands out in ${r.label}: every category is within 1.5× its usual month, and no single payment is far above that payee's usual amount.`,
      slip: rules,
      followUps: ["What is my biggest spending category?", "Is my spending going up?"],
    };
  return {
    text: `${countWord(list.length, "thing")} stand${list.length === 1 ? "s" : ""} out in ${r.label}: ${list.map((x) => `${x.label} ${c.money(x.now)} (usually ${c.money(x.usual)})`).join("; ")}.`,
    figures: list.map((x): [string, string] => [x.label, c.money(x.now)]),
    table: {
      columns: ["What", "This time", "Usual", "Why"],
      rows: list.map((x) => [x.label, c.money(x.now), c.money(x.usual), x.why]),
      numeric: [1, 2],
    },
    slip: rules,
    link: { href: `/transactions?type=expense&from=${r.start}&to=${r.end}&sort=amount`, label: "Open in Transactions" },
    followUps: ["What is my biggest spending category?", "Compare this month with last month"],
  };
}

function find(c: Ctx, s: Slots, q: string): Draft {
  const f = filterOf(c, s);
  const r: TimeRange =
    s.ranges[0] ??
    (s.followUp
      ? s.range
      : { ...defaultRange(c.today), start: addMonths(c.today, -3), end: c.today, label: "the last 3 months", wholeMonth: false });
  const income = s.metric === "income" || /\b(credits?|received|deposits?)\b/.test(q);
  const a = s.amount;
  const list = c.entries
    .filter((t) => {
      if (!inRange(t.date, r) || !matches(t, f)) return false;
      if (income ? t.type !== "income" : t.type !== "expense" && t.type !== "refund") return false;
      if (a?.comparison === "over" && t.amountMinor < a.minor) return false;
      if (a?.comparison === "under" && t.amountMinor > a.minor) return false;
      if (a && !a.comparison && t.amountMinor !== a.minor) return false;
      return true;
    })
    .sort((x, y) => y.date.localeCompare(x.date) || y.amountMinor - x.amountMinor);
  const total = sumMinor(list.map((t) => (t.type === "refund" ? -t.amountMinor : t.amountMinor)));
  const shown = list.slice(0, 10);
  const accounts = new Map(c.w.accounts.map((x) => [x.id, x.name]));
  const filterWords = [
    f.name ? `“${f.name}”` : null,
    a ? `${a.comparison === "over" ? "over" : a.comparison === "under" ? "under" : "exactly"} ${c.money(a.minor)}` : null,
  ].filter(Boolean);
  const what = income ? "income entries" : "expenses";
  if (list.length === 0)
    return {
      text: `No ${what}${filterWords.length ? ` matching ${filterWords.join(", ")}` : ""} in ${r.label}.`,
      slip: [slipRange(r)],
      link: transactionsLink(s, f, r, income ? "income" : "expense"),
      followUps: ["What is my biggest spending category?"],
    };
  return {
    text: `${countWord(list.length, income ? "income entry" : "expense", income ? "income entries" : "expenses")}${filterWords.length ? ` matching ${filterWords.join(", ")}` : ""} in ${r.label}, ${c.money(total)} in total.${list.length > shown.length ? ` The newest ${shown.length} are below.` : ""}`,
    figures: [
      ["Entries", String(list.length)],
      ["Total", c.money(total)],
    ],
    table: {
      columns: ["Date", "Description", "Account", "Amount"],
      rows: shown.map((t) => [
        formatDate(t.date),
        t.title,
        accounts.get(t.accountId) ?? "—",
        `${t.type === "refund" ? "−" : ""}${c.money(t.amountMinor)}`,
      ]),
      numeric: [3],
    },
    slip: [slipRange(r), "Posted and pending entries are both listed; refunds count against the total."],
    link: transactionsLink(s, f, r, income ? "income" : "expense"),
    followUps: f.name ? [`Is my ${f.name.toLowerCase()} spending going up?`, "and last month?"] : ["Anything unusual this month?"],
  };
}

const CADENCE_PER_MONTH: Record<string, (minor: number) => number> = {
  weekly: (m) => Math.round((m * 52) / 12),
  monthly: (m) => m,
  quarterly: (m) => Math.round(m / 3),
  annually: (m) => Math.round(m / 12),
};

function subscriptions(c: Ctx): Draft {
  const rules = c.w.rules.filter((r) => r.status === "active" && r.kind === "subscription");
  const rows = rules.map((r) => ({ name: r.title, how: "Recorded commitment", monthly: monthlyEquivalentMinor(r) }));
  const found = patternPanel(c.w).suggestions.filter((x) => x.direction === "out" && x.kind === "subscription");
  for (const x of found)
    rows.push({
      name: x.title,
      how: `Found in transactions (${x.frequency})`,
      monthly: CADENCE_PER_MONTH[x.frequency]?.(x.amountMinor) ?? x.amountMinor,
    });
  if (rows.length === 0)
    return {
      text: "No subscriptions found: none are recorded as commitments, and no repeating subscription payments show up in your transactions.",
      slip: ["Looks at active commitments of kind Subscription, plus repeating payments found by the rules on the Bills & recurring page."],
      link: { href: "/recurring", label: "Open Bills & recurring" },
    };
  rows.sort((a, b) => b.monthly - a.monthly);
  const monthly = sumMinor(rows.map((r) => r.monthly));
  return {
    text: `Your subscriptions cost about ${c.money(monthly)} a month, ${c.money(monthly * 12)} a year: ${rows.map((r) => `${r.name} ${c.money(r.monthly)}`).join(", ")}.${found.length ? ` ${countWord(found.length, "of these was", "of these were")} found in your transactions and ${found.length === 1 ? "isn't" : "aren't"} recorded yet.` : ""}`,
    figures: [
      ["Per month", c.money(monthly)],
      ["Per year", c.money(monthly * 12)],
    ],
    table: {
      columns: ["Subscription", "Source", "Per month"],
      rows: rows.slice(0, 12).map((r) => [r.name, r.how, c.money(r.monthly)]),
      numeric: [2],
    },
    slip: [
      "Recorded commitments of kind Subscription, at their monthly equivalent (yearly ÷ 12, weekly × 52 ÷ 12).",
      "Plus repeating payments found in transactions that look like subscriptions.",
      "Per year = per month × 12.",
    ],
    link: { href: "/recurring", label: "Open Bills & recurring" },
    followUps: ["What bills are coming up?", "What if I cut subscriptions by 50%?"],
  };
}

function goalWhen(c: Ctx, s: Slots): Draft {
  const active = c.w.goals.filter((g) => g.status === "active");
  const goal = s.goal ? c.w.goals.find((g) => g.id === s.goal!.id) : active.length === 1 ? active[0] : undefined;
  if (!goal) {
    if (active.length === 0)
      return {
        text: "You have no active savings goals. Add one on the Savings goals page.",
        link: { href: "/goals", label: "Open Savings goals" },
      };
    return {
      text: `Which goal? You have ${active.map((g) => g.name).join(", ")}.`,
      followUps: active.slice(0, 3).map((g) => `When will I reach ${g.name}?`),
      matched: true,
    };
  }
  const card = goalCard(goal, c.w.contributions, c.today);
  const monthly = s.amount?.minor ?? card.averageMonthlyMinor;
  const remaining = card.progress.remainingMinor;
  if (remaining <= 0)
    return {
      text: `${goal.name} is already reached: ${c.money(goal.currentMinor)} of ${c.money(goal.targetMinor)}.`,
      link: { href: "/goals", label: "Open Savings goals" },
    };
  const est = estimatedCompletion(remaining, monthly, c.today);
  const basis = s.amount ? `at ${c.money(s.amount.minor)} a month` : monthly ? `at your recent pace of ${c.money(monthly)} a month` : null;
  const deadline = goal.targetDate
    ? ` Your target date is ${formatDate(goal.targetDate)}${est ? (est <= startOfMonth(goal.targetDate) ? ", so you'd make it." : ", so you'd be late.") : "."}`
    : "";
  const needed = card.progress.requiredMonthlyMinor;
  return {
    text:
      est && basis
        ? `${goal.name}: ${c.money(remaining)} still to go. ${basis[0]!.toUpperCase()}${basis.slice(1)} you'd reach it in ${monthName(dateParts(est).month)} ${dateParts(est).year}.${deadline}${needed && !s.amount ? ` To finish by the target date you'd need ${c.money(needed)} a month.` : ""}`
        : `${goal.name}: ${c.money(remaining)} still to go, but nothing was added in the last 3 months, so there's no pace to go on. Ask “When will I reach ${goal.name} if I save ₹5,000 a month?”`,
    figures: [
      ["Target", c.money(goal.targetMinor)],
      ["Saved", c.money(goal.currentMinor)],
      ["Still to go", c.money(remaining)],
      ...(monthly ? ([["Per month", c.money(monthly)]] as Array<[string, string]>) : []),
    ],
    slip: [
      s.amount
        ? `Monthly amount: ${c.money(s.amount.minor)}, from your question.`
        : `Monthly pace: net contributions over ${card.paceWindow.start} – ${card.paceWindow.end} ÷ 3.`,
      "Months = still to go ÷ per month, rounded up; this month counts as the first.",
    ],
    link: { href: "/goals", label: "Open Savings goals" },
    followUps: [
      `When will I reach ${goal.name} if I save ${c.money(roundTo(Math.max((monthly ?? 0) * 2, 500_000), 100_000))} a month?`,
      "How are my goals doing?",
    ],
  };
}

function roundTo(minor: number, step: number): number {
  return Math.max(step, Math.round(minor / step) * step);
}

export interface PayoffPlan {
  months: number | null;
  totalInterestMinor: number;
  lastPaymentMinor: number;
}

/** Month-by-month: interest = balance × rate ÷ 12, then the payment. null months = never (payment ≤ interest). */
export function payoffPlan(outstandingMinor: number, annualRateBp: number, paymentMinor: number, maxMonths = 600): PayoffPlan {
  let balance = outstandingMinor;
  let interestTotal = 0;
  for (let month = 1; month <= maxMonths; month++) {
    const interest = monthlyInterestMinor(balance, annualRateBp);
    if (paymentMinor <= interest) return { months: null, totalInterestMinor: interestTotal, lastPaymentMinor: 0 };
    interestTotal += interest;
    balance += interest;
    if (balance <= paymentMinor) return { months: month, totalInterestMinor: interestTotal, lastPaymentMinor: balance };
    balance -= paymentMinor;
  }
  return { months: null, totalInterestMinor: interestTotal, lastPaymentMinor: 0 };
}

function debtPayoff(c: Ctx, s: Slots): Draft {
  const v = debtsView(c.w);
  const open = v.summary.rows.filter((r) => r.outstandingMinor > 0);
  const row = s.debt ? v.summary.rows.find((r) => r.id === s.debt!.id) : open.length === 1 ? open[0] : undefined;
  if (!row) {
    if (open.length === 0) return { text: "You have no debts with anything outstanding.", link: { href: "/debts", label: "Open Debts" } };
    return {
      text: `Which debt? You have ${open.map((r) => r.name).join(", ")}.`,
      followUps: open.slice(0, 3).map((r) => `When will ${r.name} be cleared?`),
    };
  }
  if (row.outstandingMinor <= 0) return { text: `${row.name} has nothing outstanding.`, link: { href: "/debts", label: "Open Debts" } };
  const payment = s.amount?.minor ?? row.monthlyObligationMinor;
  if (!payment)
    return {
      text: `${row.name} has ${c.money(row.outstandingMinor)} outstanding, but no EMI or minimum due is entered. Tell me how much you'd pay, e.g. “When will ${row.name} be cleared if I pay ₹5,000 a month?”`,
      figures: [["Outstanding", c.money(row.outstandingMinor)]],
      followUps: [`When will ${row.name} be cleared if I pay ₹5,000 a month?`],
    };
  const rateBp = row.interestRateBp ?? 0;
  const plan = payoffPlan(row.outstandingMinor, rateBp, payment);
  const first = startOfMonth(row.nextDueDate && row.nextDueDate >= c.today ? row.nextDueDate : addMonths(c.today, 1));
  const slip = [
    `Outstanding now: ${c.money(row.outstandingMinor)}${row.outstandingSource === "card-ledger" ? " (from the linked card's entries)" : ""}.`,
    rateBp
      ? `Interest: ${formatBasisPoints(rateBp, 2)} a year → each month, balance × ${formatBasisPoints(rateBp, 2)} ÷ 12, rounded to the paisa.`
      : "No interest rate is entered, so interest is counted as zero.",
    `Payment: ${c.money(payment)} a month${s.amount ? ", from your question" : row.obligationBasis === "emi" ? " (the EMI)" : " (the minimum due)"}, starting ${monthName(dateParts(first).month)} ${dateParts(first).year}.`,
  ];
  if (plan.months === null) {
    const interest = monthlyInterestMinor(row.outstandingMinor, rateBp);
    return {
      text: `At ${c.money(payment)} a month, ${row.name} would never be cleared: the interest alone is about ${c.money(interest)} a month. You'd need to pay more than that to bring the balance down.`,
      figures: [
        ["Outstanding", c.money(row.outstandingMinor)],
        ["Interest this month", c.money(interest)],
        ["Payment", c.money(payment)],
      ],
      slip,
      link: { href: "/debts", label: "Open Debts" },
      followUps: [`When will ${row.name} be cleared if I pay ${c.money(roundTo(interest * 3, 100_000))} a month?`],
    };
  }
  const end = addMonths(first, plan.months - 1);
  return {
    text: `Paying ${c.money(payment)} a month, ${row.name} (${c.money(row.outstandingMinor)} now) would be cleared in ${countWord(plan.months, "month")}, by ${monthName(dateParts(end).month)} ${dateParts(end).year}, with about ${c.money(plan.totalInterestMinor)} of interest on top. The last payment would be ${c.money(plan.lastPaymentMinor)}.`,
    figures: [
      ["Outstanding", c.money(row.outstandingMinor)],
      ["Per month", c.money(payment)],
      ["Months", String(plan.months)],
      ["Interest in total", c.money(plan.totalInterestMinor)],
    ],
    slip: [...slip, "Fees, late charges and new spending on the card are not included."],
    link: { href: "/debts", label: "Open Debts" },
    followUps: [
      `When will ${row.name} be cleared if I pay ${c.money(roundTo(payment * 2, 100_000))} a month?`,
      "How much do I owe in total?",
    ],
    caveats: [NOT_ADVICE],
  };
}

function whatIf(c: Ctx, s: Slots): Draft {
  const f = filterOf(c, s);
  const months = lastFullMonths(c.today, 3);
  const base = Math.round(sumMinor(months.map((m) => spendIn(c, f, m).minor)) / months.length);
  const what = f.name ?? "spending";
  if (base <= 0)
    return {
      text: `There's no ${what} in the last 3 full months to cut from.`,
      slip: [`Months: ${months.map((m) => m.label).join(", ")}.`],
    };
  const cut = s.percentBp !== null ? Math.round((base * s.percentBp) / 10_000) : s.amount ? Math.min(s.amount.minor, base) : null;
  if (cut === null)
    return {
      text: `How much would you cut ${what} by? For example “What if I cut ${what} by 20%?”`,
      followUps: [`What if I cut ${what} by 20%?`, `What if I spend ₹2,000 less on ${what} a month?`],
    };
  const income = Math.round(sumMinor(months.map((m) => periodTotals(c.entries, m).incomeMinor)) / months.length);
  const expenses = Math.round(sumMinor(months.map((m) => periodTotals(c.entries, m).expensesMinor)) / months.length);
  const rateNow = formatRatio(ratio(income - expenses, income), 1);
  const rateAfter = formatRatio(ratio(income - expenses + cut, income), 1);
  return {
    text: `You've spent about ${c.money(base)} a month on ${what} lately. Cutting it by ${s.percentBp !== null ? formatBasisPoints(s.percentBp, 0) : c.money(cut)} would save ${c.money(cut)} a month, ${c.money(cut * 12)} a year.${rateNow && rateAfter ? ` Your savings rate would go from about ${rateNow} to ${rateAfter}.` : ""}`,
    figures: [
      [`${titleCase(what)} per month now`, c.money(base)],
      ["Saved per month", c.money(cut)],
      ["Saved per year", c.money(cut * 12)],
    ],
    slip: [
      `Monthly ${what}: the average of ${months.map((m) => m.label).join(", ")}.`,
      s.percentBp !== null
        ? `Cut = monthly × ${formatBasisPoints(s.percentBp, 0)}, rounded to the paisa.`
        : "Cut = the amount in your question (never more than the monthly figure).",
      "Per year = per month × 12. Savings rate = (income − spending) ÷ income, on the same months.",
    ],
    caveats: [NOT_ADVICE],
    followUps: [`Is my ${what.toLowerCase()} going up?`, "What is my savings rate?"],
  };
}

const DELEGATED_LINKS: Partial<Record<Intent, AnswerLink>> = {
  budgets: { href: "/budgets", label: "Open Budgets" },
  bills: { href: "/recurring", label: "Open Bills & recurring" },
  pay: { href: "/income", label: "Open Income" },
  cash: { href: "/accounts", label: "Open Accounts" },
  outlook: { href: "/forecast", label: "Open Forecast" },
  goals: { href: "/goals", label: "Open Savings goals" },
  debts: { href: "/debts", label: "Open Debts" },
  investments: { href: "/investments", label: "Open Investments" },
  afford: { href: "/forecast", label: "Open Forecast" },
};

function delegated(c: Ctx, intent: keyof typeof computedHandlers, q: string): Draft {
  const a: ComputedAnswer = computedHandlers[intent](q, c.analystContext());
  return {
    text: a.answer,
    figures: a.figuresUsed.map((f): [string, string] => [f.label, f.value]),
    caveats: a.caveats,
    followUps: a.followUps,
    link: DELEGATED_LINKS[intent],
    matched: a.matched,
    slip: ["Worked out from the same figures as the page linked below."],
  };
}

function cashAnswer(c: Ctx, s: Slots, q: string): Draft {
  if (!s.account) return delegated(c, "cash", q);
  const account = c.w.accounts.find((a) => a.id === s.account!.id);
  if (!account) return delegated(c, "cash", q);
  const balance = accountBalance(account, c.entries, c.today).balanceMinor;
  const owed = account.nature === "liability";
  return {
    text: owed ? `You owe ${c.money(balance)} on ${account.name}.` : `${account.name} has ${c.money(balance)}.`,
    figures: [[account.name, c.money(balance)]],
    slip: [
      `Opening balance ${c.money(account.openingBalanceMinor)} on ${formatDate(account.openingBalanceDate)}, plus every posted entry since, up to today.`,
    ],
    link: { href: `/accounts/${account.id}`, label: `Open ${account.name}` },
    followUps: ["How much cash will I have in 30 days?"],
  };
}

export const CAPABILITIES: ReadonlyArray<[string, string]> = [
  ["Spending and income", "How much did I spend on food in October?"],
  ["Compare periods", "Compare this month with last month"],
  ["Trends", "Is my food spending going up?"],
  ["Biggest categories and shops", "Which shops did I spend most at this month?"],
  ["Anything unusual", "Anything unusual this month?"],
  ["Find transactions", "Show my expenses over ₹5,000 in the last 3 months"],
  ["Subscriptions", "How much do my subscriptions cost?"],
  ["Bills and pay", "What bills are coming up?"],
  ["Cash and forecast", "How much cash will I have in 30 days?"],
  ["Goals", "When will I reach my goal if I save ₹5,000 a month?"],
  ["Debts", "When will my loan be cleared if I pay ₹10,000 a month?"],
  ["What-if", "What if I cut food by 20%?"],
  ["Affordability", "Can I afford ₹15,000?"],
];

function help(c: Ctx): Draft {
  return {
    text: "I answer questions about your own records with fixed rules: no AI, and nothing leaves FinSight. You can name a category, a shop, an account, a goal or a debt, and a period like “in October”, “last 3 months”, “this financial year” or “1–15 Nov”. Follow-ups work too: “and last month?”, “what about Swiggy?”.",
    table: { columns: ["Ask about", "For example"], rows: CAPABILITIES.map(([a, b]) => [a, b]), numeric: [] },
    followUps: starterQuestions(c.w).slice(0, 4),
  };
}

// ---------------------------------------------------------------------------
// Entry points
// ---------------------------------------------------------------------------

/** Questions to offer, built from the user's own records. */
export function starterQuestions(w: Workspace): string[] {
  const c = new Ctx(w);
  const out: string[] = [];
  const month = defaultRange(w.settings.today);
  const lastMonth = previousRange(month);
  const byCat = spendingByCategory(c.entries, w.categories, month).rows.filter((r) => r.spentMinor > 0 && r.categoryId !== "uncategorised");
  const topCat =
    byCat[0] ??
    spendingByCategory(c.entries, w.categories, lastMonth).rows.find((r) => r.spentMinor > 0 && r.categoryId !== "uncategorised");
  if (topCat) {
    out.push(`How much did I spend on ${topCat.name.toLowerCase()} this month?`);
    out.push(`Is my ${topCat.name.toLowerCase()} spending going up?`);
  } else out.push("How much did I spend this month?");
  out.push("Compare this month with last month");
  out.push("Anything unusual this month?");
  const goal = w.goals.find((g) => g.status === "active");
  if (goal) out.push(`When will I reach ${goal.name}?`);
  const debt = debtsView(w).summary.rows.find((r) => r.outstandingMinor > 0);
  if (debt)
    out.push(
      `When will ${debt.name} be cleared if I pay ${c.money(roundTo(Math.max(debt.monthlyObligationMinor ?? 0, 500_000), 100_000))} a month?`,
    );
  out.push("How much do my subscriptions cost?");
  out.push("What bills are coming up?");
  out.push("Can I afford ₹15,000?");
  return [...new Set(out)].slice(0, 8);
}

function notUnderstood(c: Ctx, u: Understanding): Draft {
  const caught = [
    ...u.entities.slice(0, 2).map((e) => `${e.kind === "merchant" ? "the payee" : `the ${e.kind}`} “${e.name}”`),
    ...u.ranges.slice(0, 1).map((r) => r.label),
    ...(u.amount ? [c.money(u.amount.minor)] : []),
  ];
  return {
    text: `I couldn't work out what to calculate${caught.length ? `. I did catch ${caught.join(", ")}` : ""}. Try one of these, or ask “what can you answer?”.`,
    followUps: starterQuestions(c.w).slice(0, 3),
    matched: false,
    caveats: [
      "Answers come from fixed rules over your own records, so questions need a recognisable topic (spending, income, bills, goals, debts…).",
    ],
  };
}

export interface AskOptions {
  /** The previous answer's context, for follow-ups like “and last month?”. */
  previous?: AssistantContext | null;
  vocabulary?: Vocabulary;
}

/** Answer one question from the workspace. Deterministic: same records + question → same answer. */
export function askFinSight(question: string, w: Workspace, options: AskOptions = {}): AnalystAnswer {
  const c = new Ctx(w);
  const vocab = options.vocabulary ?? buildVocabulary(w);
  const u = understand(question, w, vocab);
  const s = toSlots(u, w, options.previous ?? null);
  if (!s) return finish(notUnderstood(c, u), null);

  let d: Draft;
  switch (s.intent) {
    case "help":
      d = help(c);
      break;
    case "spend":
    case "income":
      d = spend(c, s.intent === "income" ? { ...s, metric: "income" } : s);
      break;
    case "savings":
      d = savings(c, s);
      break;
    case "compare":
      d = compare(c, s);
      break;
    case "trend":
      d = trend(c, s);
      break;
    case "top":
      d = top(c, s, u.q);
      break;
    case "unusual":
      d = unusual(c, s);
      break;
    case "find":
      d = find(c, s, u.q);
      break;
    case "subscriptions":
      d = subscriptions(c);
      break;
    case "goal-when":
      d = goalWhen(c, s);
      break;
    case "debt-payoff":
      d = debtPayoff(c, s);
      break;
    case "what-if":
      d = whatIf(c, s);
      break;
    case "cash":
      d = cashAnswer(c, s, u.q);
      break;
    case "afford":
    case "budgets":
    case "bills":
    case "pay":
    case "outlook":
    case "goals":
    case "debts":
    case "investments":
      d = delegated(c, s.intent, u.q);
      break;
  }
  return finish(d, {
    intent: s.intent,
    category: s.category,
    merchant: s.merchant,
    account: s.account,
    goal: s.goal,
    debt: s.debt,
    range: { start: s.range.start, end: s.range.end, label: s.range.label, wholeMonth: s.range.wholeMonth },
    metric: s.metric,
  });
}

function finish(d: Draft, context: AssistantContext | null): AnalystAnswer {
  return {
    answer: d.text,
    figuresUsed: (d.figures ?? []).slice(0, 12).map(([label, value]) => ({ label: label.slice(0, 120), value: value.slice(0, 60) })),
    caveats: (d.caveats ?? []).slice(0, 6),
    followUps: [...new Set(d.followUps ?? [])].slice(0, 4),
    source: "computed",
    matched: d.matched ?? true,
    ...(d.table && d.table.rows.length ? { table: { ...d.table, rows: d.table.rows.slice(0, 12) } } : {}),
    ...(d.chart && d.chart.points.length >= 2 ? { chart: d.chart } : {}),
    ...(d.slip?.length ? { slip: d.slip.slice(0, 10) } : {}),
    ...(d.link ? { link: d.link } : {}),
    ...(context ? { context } : {}),
  };
}

export { monthRange };
