/**
 * Computed answers: common questions answered by fixed rules over the
 * analyst context. No AI is involved and nothing leaves the app; the UI labels
 * these "Computed from your records — not AI". Pure, so it also runs in the
 * browser for the development preview.
 */
import { formatDate, type IsoDate } from "@/lib/finance/dates";
import { formatMoney } from "@/lib/finance/money";
import type { AnalystContext, CategorySummary, Figure } from "./context";
import type { AnalystAnswer } from "./schema";

export const SUGGESTED_QUESTIONS = [
  "How much did I spend on food this month?",
  "What is my savings rate?",
  "What is my biggest spending category?",
  "Can I afford ₹15,000?",
  "When is my salary due?",
  "How are my budgets doing?",
  "What bills are coming up?",
  "How much cash will I have in 30 days?",
] as const;

type Answer = Omit<AnalystAnswer, "source">;

const NOT_ADVICE = "This is arithmetic on your own records, not financial advice.";

function money(ctx: AnalystContext, minor: number): string {
  return formatMoney(minor, ctx.currency);
}

function date(d: IsoDate): string {
  return formatDate(d);
}

function answer(text: string, figures: Array<[string, string]>, caveats: string[] = [], followUps: string[] = []): Answer {
  return {
    answer: text,
    figuresUsed: figures.slice(0, 12).map(([label, value]) => ({ label, value })),
    caveats: caveats.slice(0, 6),
    followUps: followUps.slice(0, 4),
    matched: true,
  };
}

/** "₹15,000", "15000", "15k", "1.5 lakh", "2 crore" → minor units. Ignores bare small numbers and years. */
export function parseAmount(question: string): number | null {
  const re = /(₹|rs\.?|inr)?\s*(\d[\d,]*(?:\.\d+)?)\s*(k|thousand|lakhs?|lacs?|l|crores?|cr)?\b/gi;
  for (const m of question.matchAll(re)) {
    const symbol = m[1];
    const unit = (m[3] ?? "").toLowerCase();
    const n = Number((m[2] ?? "").replace(/,/g, ""));
    if (!Number.isFinite(n)) continue;
    const factor =
      unit.startsWith("k") || unit === "thousand"
        ? 1_000
        : unit.startsWith("la") || unit === "l"
          ? 100_000
          : unit.startsWith("cr")
            ? 10_000_000
            : 1;
    if (!symbol && factor === 1 && (n < 100 || (Number.isInteger(n) && n >= 1900 && n <= 2100))) continue;
    return Math.round(n * factor * 100);
  }
  return null;
}

function findCategory(
  q: string,
  list: readonly CategorySummary[],
): { top: CategorySummary; child?: { name: string; spent: Figure } } | null {
  let best: { top: CategorySummary; child?: { name: string; spent: Figure }; len: number } | null = null;
  for (const top of list) {
    if (q.includes(top.name.toLowerCase()) && (!best || top.name.length > best.len)) best = { top, len: top.name.length };
    for (const child of top.children) {
      if (q.includes(child.name.toLowerCase()) && (!best || child.name.length > best.len)) best = { top, child, len: child.name.length };
    }
  }
  return best;
}

function knownCategoryIn(q: string, names: readonly string[]): string | null {
  return [...names].sort((a, b) => b.length - a.length).find((n) => q.includes(n.toLowerCase())) ?? null;
}

const FALLBACK_FOLLOW_UPS = [SUGGESTED_QUESTIONS[0], SUGGESTED_QUESTIONS[1], SUGGESTED_QUESTIONS[3]];

export function computedAnswer(question: string, ctx: AnalystContext): AnalystAnswer {
  return { ...route(question.toLowerCase(), ctx), source: "computed" };
}

function route(q: string, ctx: AnalystContext): Answer {
  if (/\bafford\b|can i (buy|spend|pay)|is it ok(ay)? to spend/.test(q)) return afford(q, ctx);
  if (/salary|pay ?day|\bpaid\b|my pay\b|pay (due|come|arrive)|income (due|expected)/.test(q)) return pay(ctx);
  if (/budget/.test(q)) return budgets(q, ctx);
  if (/saving(s)? rate|how much (did|have|do) i save|net saving|saved this month/.test(q)) return savings(ctx);
  if (/\b(biggest|largest|most|top|highest)\b.*\b(categor|spend|expense|cost)|where (did|does|is) (my|the) money go/.test(q))
    return biggest(q, ctx);
  if (/\bgoals?\b|saving for|target/.test(q)) return goals(ctx);
  if (/\bdebts?\b|\bloans?\b|\bemi\b|\bowe\b|credit card/.test(q)) return debts(ctx);
  if (/\bbills?\b|upcoming|coming up|due (soon|this|next)|subscriptions?/.test(q)) return bills(ctx);
  if (/forecast|in 30 days|next (30 days|month)|end of (the )?month|run out|will i have/.test(q)) return outlook(ctx);
  if (/spend|spent|expense|cost|pay(ing)? for/.test(q)) return spending(q, ctx);
  if (/income|earn|made this month/.test(q)) return income(q, ctx);
  if (/\bcash\b|\bbalance\b|how much (money )?do i have/.test(q)) return cash(ctx);
  if (/invest|portfolio|mutual fund|stocks?/.test(q)) return investments(ctx);
  return {
    answer:
      "I couldn't match that to one of the questions FinSight can answer from your records without AI. Try asking about spending in a category, your savings rate, budgets, bills, pay, goals, debts or your 30-day cash outlook.",
    figuresUsed: [],
    caveats: ["Answers here come from fixed calculations. Connect an AI provider in Settings for open-ended questions."],
    followUps: FALLBACK_FOLLOW_UPS,
    matched: false,
  };
}

function lastMonthAsked(q: string): boolean {
  return (
    /last month|previous month|in (january|february|march|april|may|june|july|august|september|october|november|december)\b/.test(q) &&
    /last|previous/.test(q)
  );
}

function spending(q: string, ctx: AnalystContext): Answer {
  const last = lastMonthAsked(q);
  const period = last ? ctx.lastMonth : ctx.thisMonth;
  const list = last ? ctx.categoriesLastMonth : ctx.categoriesThisMonth;
  const found = findCategory(q, list);
  if (found) {
    const { top, child } = found;
    const target = child ?? { name: top.name, spent: top.spent };
    const parts = child ? [] : top.children.slice(0, 3).map((c) => `${c.name} ${c.spent.text}`);
    return answer(
      `You spent ${target.spent.text} on ${target.name} in ${period.label}${child ? ` (part of ${top.name}, ${top.spent.text} in total)` : top.share ? `, ${top.share} of your spending` : ""}.${parts.length ? ` Biggest parts: ${parts.join(", ")}.` : ""}`,
      [
        [`${target.name} · ${period.label}`, target.spent.text],
        ["Total spending", period.expenses.text],
      ],
      ["Spending is posted expenses minus refunds. Pending entries are not counted."],
      [
        last ? `How much did I spend on ${target.name} this month?` : `How much did I spend on ${target.name} last month?`,
        "How are my budgets doing?",
      ],
    );
  }
  const named = knownCategoryIn(q, ctx.knownCategories);
  if (named) {
    return answer(
      `No posted spending on ${named} in ${period.label}.`,
      [[`${named} · ${period.label}`, money(ctx, 0)]],
      ["Pending entries are not counted until they post."],
      ["What is my biggest spending category?"],
    );
  }
  return answer(
    `You spent ${period.expenses.text} in ${period.label}${last ? "" : " so far"}, against income of ${period.income.text}.`,
    [
      [`Spending · ${period.label}`, period.expenses.text],
      [`Income · ${period.label}`, period.income.text],
    ],
    period.pendingEntries
      ? [`${period.pendingEntries} pending entr${period.pendingEntries === 1 ? "y is" : "ies are"} not counted yet.`]
      : [],
    ["What is my biggest spending category?", "What is my savings rate?"],
  );
}

function biggest(q: string, ctx: AnalystContext): Answer {
  const last = lastMonthAsked(q);
  const period = last ? ctx.lastMonth : ctx.thisMonth;
  const list = last ? ctx.categoriesLastMonth : ctx.categoriesThisMonth;
  const [first, second, third] = list;
  if (!first) return answer(`There's no posted spending in ${period.label} yet.`, [], [], ["What bills are coming up?"]);
  const others = [second, third].filter((c): c is CategorySummary => Boolean(c));
  return answer(
    `${first.name} is your biggest category in ${period.label}: ${first.spent.text}${first.share ? `, ${first.share} of spending` : ""}.${others.length ? ` Next: ${others.map((c) => `${c.name} ${c.spent.text}`).join(", ")}.` : ""}`,
    [
      [first.name, first.spent.text],
      ...others.map((c): [string, string] => [c.name, c.spent.text]),
      ["Total spending", period.expenses.text],
    ],
    [],
    [`How much did I spend on ${first.name} last month?`, "How are my budgets doing?"],
  );
}

function savings(ctx: AnalystContext): Answer {
  const m = ctx.thisMonth;
  const l = ctx.lastMonth;
  if (!m.savingsRate) {
    return answer(
      `There's no posted income in ${m.label} yet, so there's no savings rate. You've spent ${m.expenses.text} so far.${l.savingsRate ? ` Last month (${l.label}) it was ${l.savingsRate}.` : ""}`,
      [
        [`Spending · ${m.label}`, m.expenses.text],
        ...(l.savingsRate ? [[`Savings rate · ${l.label}`, l.savingsRate] as [string, string]] : []),
      ],
      ["Savings rate = (income − spending) ÷ income."],
      ["When is my salary due?"],
    );
  }
  return answer(
    `Your savings rate for ${m.label} is ${m.savingsRate}: you kept ${m.netSavings.text} of ${m.income.text} income.${l.savingsRate ? ` In ${l.label} it was ${l.savingsRate}.` : ""}`,
    [
      ["Income", m.income.text],
      ["Spending", m.expenses.text],
      ["Net savings", m.netSavings.text],
      ["Savings rate", m.savingsRate],
    ],
    ["Savings rate = (income − spending) ÷ income. Transfers between your accounts don't count."],
    ["What is my biggest spending category?", "How much cash will I have in 30 days?"],
  );
}

function afford(q: string, ctx: AnalystContext): Answer {
  const amount = parseAmount(q);
  if (amount === null) {
    return { ...answer("Tell me the amount, for example “Can I afford ₹15,000?”", [], [], ["Can I afford ₹15,000?"]), matched: false };
  }
  const cash = ctx.cash.available;
  const f = ctx.forecast30;
  if (!f) {
    return answer(
      `You have ${cash.text} in bank, cash and wallet accounts. Bills of ${ctx.upcomingBillsTotal.text} are due in the next 30 days.`,
      [
        ["Cash available", cash.text],
        ["Bills in the next 30 days", ctx.upcomingBillsTotal.text],
      ],
      ["Add accounts to get a 30-day forecast.", NOT_ADVICE],
    );
  }
  const after = f.lowest.minor - amount;
  const afterConservative = f.conservativeClosing.minor - amount;
  const verdict =
    after >= 0
      ? `Spending ${money(ctx, amount)} now would leave your lowest point at ${money(ctx, after)}, so the expected forecast stays above zero.`
      : `Spending ${money(ctx, amount)} now would take your lowest point to ${money(ctx, after)}: below zero in the expected forecast.`;
  return answer(
    `You have ${cash.text} in bank, cash and wallet accounts, and ${ctx.upcomingBillsTotal.text} of bills due in the next 30 days. The expected forecast's lowest balance is ${f.lowest.text} on ${date(f.lowestDate)}. ${verdict} In the cautious scenario you'd end the 30 days with ${money(ctx, afterConservative)}.`,
    [
      ["Cash available", cash.text],
      ["Bills in the next 30 days", ctx.upcomingBillsTotal.text],
      ["Lowest expected balance", f.lowest.text],
      ["Purchase", money(ctx, amount)],
      ["Lowest balance after it", money(ctx, after)],
    ],
    [
      "The forecast assumes your usual everyday spending and scheduled pay and bills.",
      ...(ctx.cash.emergencyMonths ? [`Your cash currently covers ${ctx.cash.emergencyMonths} months of spending.`] : []),
      NOT_ADVICE,
    ],
    ["How much cash will I have in 30 days?", "What bills are coming up?"],
  );
}

function pay(ctx: AnalystContext): Answer {
  const waiting = ctx.expectedPay.filter((p) => p.status === "awaiting" || p.status === "delayed" || p.status === "partial");
  const next = ctx.expectedPay.filter((p) => p.status === "expected").sort((a, b) => a.date.localeCompare(b.date))[0];
  if (!next && waiting.length === 0) {
    const src = ctx.incomeSources.filter((s) => s.nextDate).sort((a, b) => (a.nextDate ?? "").localeCompare(b.nextDate ?? ""))[0];
    if (!src) return answer("No scheduled pay is set up. Add an income source with its next pay date to see this.", [], [], []);
    return answer(`${src.name} is next expected on ${date(src.nextDate!)}: ${src.amount.text}.`, [[src.name, src.amount.text]]);
  }
  const lines: string[] = [];
  const figures: Array<[string, string]> = [];
  for (const p of waiting) {
    lines.push(
      p.status === "partial"
        ? `${p.source}: ${p.received.text} of ${p.expected.text} received for ${date(p.date)}.`
        : `${p.source} (${p.expected.text}) was due on ${date(p.date)} and isn't recorded yet${p.daysLate ? ` — ${p.daysLate} day${p.daysLate === 1 ? "" : "s"} late` : ""}.`,
    );
    figures.push([`${p.source} · ${date(p.date)}`, p.expected.text]);
  }
  if (next) {
    lines.push(`${next.source} is next expected on ${date(next.date)}: ${next.expected.text}.`);
    figures.push([`${next.source} · ${date(next.date)}`, next.expected.text]);
  }
  return answer(lines.join(" "), figures, waiting.length ? ["Pay counts as income once you record it on the Income page."] : [], [
    "What bills are coming up?",
  ]);
}

function budgets(q: string, ctx: AnalystContext): Answer {
  if (ctx.budgets.length === 0)
    return answer("You haven't set any budgets yet. Add one on the Budgets page to track spending against a limit.", []);
  const named = ctx.budgets.find((b) => q.includes(b.name.toLowerCase()));
  const list = named ? [named] : ctx.budgets;
  const over = list.filter((b) => b.health === "over");
  const watch = list.filter((b) => b.health === "watch");
  const text = list
    .map((b) =>
      b.health === "over"
        ? `${b.name}: over by ${money(ctx, -b.remaining.minor)} (${b.spent.text} of ${b.limit.text}).`
        : `${b.name}: ${b.spent.text} of ${b.limit.text} used${b.used ? ` (${b.used})` : ""}, ${b.remaining.text} left${b.daysLeft !== null ? ` with ${b.daysLeft} day${b.daysLeft === 1 ? "" : "s"} to go` : ""}.`,
    )
    .join(" ");
  const lead = named
    ? ""
    : over.length
      ? `${over.length} budget${over.length === 1 ? " is" : "s are"} over. `
      : watch.length
        ? `${watch.length} budget${watch.length === 1 ? " needs" : "s need"} watching. `
        : "All budgets are on track. ";
  return answer(
    lead + text,
    list.map((b): [string, string] => [`${b.name} spent`, b.spent.text]),
    ["Rollover budgets include last period's unspent amount in their limit."],
    named ? ["How are my budgets doing?"] : ["What is my biggest spending category?"],
  );
}

function bills(ctx: AnalystContext): Answer {
  if (ctx.upcomingBills.length === 0)
    return answer(
      "No scheduled bills or commitments are due in the next 30 days.",
      [],
      ["Only active commitments with a schedule are included."],
    );
  const top = ctx.upcomingBills.slice(0, 6);
  return answer(
    `${ctx.upcomingBills.length} payment${ctx.upcomingBills.length === 1 ? "" : "s"} due in the next 30 days, ${ctx.upcomingBillsTotal.text} in total: ${top.map((b) => `${b.title} ${b.amount.text} on ${date(b.date)}`).join("; ")}${ctx.upcomingBills.length > top.length ? "; and more" : ""}.`,
    [...top.map((b): [string, string] => [b.title, b.amount.text]), ["Total", ctx.upcomingBillsTotal.text]],
    [],
    ["Can I afford ₹15,000?", "How much cash will I have in 30 days?"],
  );
}

function outlook(ctx: AnalystContext): Answer {
  const f = ctx.forecast30;
  if (!f) return answer("There's no forecast yet: add your accounts with their balances first.", [], ctx.dataNotes);
  return answer(
    `Starting from ${ctx.cash.available.text}, the expected forecast ends the next 30 days at ${f.expectedClosing.text} (cautious ${f.conservativeClosing.text}, hopeful ${f.optimisticClosing.text}). The lowest point is ${f.lowest.text} on ${date(f.lowestDate)}.${f.shortfallDate ? ` It goes below zero on ${date(f.shortfallDate)}.` : ""}`,
    [
      ["Cash now", ctx.cash.available.text],
      ["Expected in 30 days", f.expectedClosing.text],
      ["Cautious", f.conservativeClosing.text],
      ["Hopeful", f.optimisticClosing.text],
      ["Lowest point", f.lowest.text],
    ],
    ["Uses scheduled pay and bills plus your average everyday spending over the last 90 days.", NOT_ADVICE],
    ["What bills are coming up?", "Can I afford ₹15,000?"],
  );
}

function income(q: string, ctx: AnalystContext): Answer {
  const last = lastMonthAsked(q);
  const p = last ? ctx.lastMonth : ctx.thisMonth;
  return answer(
    `You recorded ${p.income.text} of income in ${p.label}.`,
    [[`Income · ${p.label}`, p.income.text]],
    ["Only posted income counts; pay you haven't recorded yet is not included."],
    ["When is my salary due?", "What is my savings rate?"],
  );
}

function goals(ctx: AnalystContext): Answer {
  const active = ctx.goals.filter((g) => g.status !== "achieved");
  if (ctx.goals.length === 0) return answer("You haven't set any savings goals yet.", []);
  const done = ctx.goals.filter((g) => g.status === "achieved");
  const text = active
    .map(
      (g) =>
        `${g.name}: ${g.saved.text} of ${g.target.text}${g.progress ? ` (${g.progress})` : ""}${g.neededPerMonth ? `, needing ${g.neededPerMonth.text} a month${g.targetDate ? ` to reach it by ${date(g.targetDate)}` : ""}` : ""}.`,
    )
    .join(" ");
  return answer(
    `${text}${done.length ? ` Reached: ${done.map((g) => g.name).join(", ")}.` : ""}`.trim(),
    active.map((g): [string, string] => [`${g.name} saved`, g.saved.text]),
  );
}

function debts(ctx: AnalystContext): Answer {
  if (ctx.debts.items.length === 0) return answer("No debts are recorded.", []);
  return answer(
    `You owe ${ctx.debts.outstanding.text} across ${ctx.debts.items.length} debt${ctx.debts.items.length === 1 ? "" : "s"}, with ${ctx.debts.monthlyObligation.text} due each month. ${ctx.debts.items
      .map((d) => `${d.name}: ${d.outstanding.text}${d.rate ? ` at ${d.rate}` : ""}${d.nextDue ? `, next due ${date(d.nextDue)}` : ""}.`)
      .join(" ")}`,
    [
      ["Total owed", ctx.debts.outstanding.text],
      ["Monthly payments", ctx.debts.monthlyObligation.text],
    ],
    ["Card debts use the card account's balance in FinSight."],
  );
}

function cash(ctx: AnalystContext): Answer {
  return answer(
    `You have ${ctx.cash.available.text} across your bank, cash and wallet accounts.${ctx.cash.emergencyMonths ? ` That covers about ${ctx.cash.emergencyMonths} months of your average spending.` : ""}`,
    [
      ["Cash available", ctx.cash.available.text],
      ...(ctx.cash.monthlySpendingAverage ? [["Average monthly spending", ctx.cash.monthlySpendingAverage.text] as [string, string]] : []),
    ],
    ["Active accounts in your main currency. Pending entries are not counted."],
    ["How much cash will I have in 30 days?"],
  );
}

function investments(ctx: AnalystContext): Answer {
  const i = ctx.investments;
  if (!i) return answer("No investments are recorded.", []);
  return answer(
    `You've put ${i.invested.text} into ${i.holdings} holding${i.holdings === 1 ? "" : "s"}, now valued at ${i.value.text}${i.simpleReturn ? ` (a simple return of ${i.simpleReturn})` : ""}.`,
    [
      ["Invested", i.invested.text],
      ["Current value", i.value.text],
    ],
    ["Values are the latest ones you entered, not live prices.", NOT_ADVICE],
  );
}

/** The single-purpose answers, for Ask FinSight to reuse once it has worked out what was asked. */
export const computedHandlers = {
  afford: (q: string, ctx: AnalystContext): Answer => afford(q, ctx),
  pay: (_q: string, ctx: AnalystContext): Answer => pay(ctx),
  budgets: (q: string, ctx: AnalystContext): Answer => budgets(q, ctx),
  bills: (_q: string, ctx: AnalystContext): Answer => bills(ctx),
  outlook: (_q: string, ctx: AnalystContext): Answer => outlook(ctx),
  goals: (_q: string, ctx: AnalystContext): Answer => goals(ctx),
  debts: (_q: string, ctx: AnalystContext): Answer => debts(ctx),
  cash: (_q: string, ctx: AnalystContext): Answer => cash(ctx),
  investments: (_q: string, ctx: AnalystContext): Answer => investments(ctx),
} as const;
export type ComputedAnswer = Answer;
