/**
 * Repeating-payment detection: spots money that moves on a regular schedule in
 * the user's transactions (salary, rent, EMIs, subscriptions, bills) and turns
 * each into a suggestion the user can add as a commitment or income source.
 *
 * Fixed rules only, not AI. Every suggestion carries a slip with the figures
 * it rests on. See docs/CALCULATIONS.md, "Repeating-payment detection".
 */
import type { COMMITMENT_KINDS, INCOME_TYPES, IncomeSource, RecurringRule, Transaction } from "@/lib/data/rows";
import { addDays, addMonths, dateParts, daysBetween, formatDate, type IsoDate } from "@/lib/finance/dates";
import { formatMoney } from "@/lib/finance/money";
import type { CalcSlip } from "@/lib/overview/build-overview";

export type CommitmentKind = (typeof COMMITMENT_KINDS)[number];
export type IncomeType = (typeof INCOME_TYPES)[number];
export type PatternCadence = "weekly" | "monthly" | "quarterly" | "annually";

export interface RecurringSuggestion {
  /** Stable id for dismissing: direction plus merchant key. */
  id: string;
  merchantKey: string;
  title: string;
  direction: "in" | "out";
  /** For money going out. */
  kind: CommitmentKind | null;
  /** For money coming in. */
  incomeType: IncomeType | null;
  /** Median amount per occurrence. */
  amountMinor: number;
  frequency: PatternCadence;
  nextDueDate: IsoDate;
  occurrences: number;
  firstDate: IsoDate;
  lastDate: IsoDate;
  /** Periods with no payment between the first and the last. */
  missed: number;
  confidence: "high" | "medium";
  /** Most used account and category, to prefill the new record. */
  accountId: string | null;
  categoryId: string | null;
  slip: CalcSlip;
}

export const CADENCES: Record<PatternCadence, { min: number; max: number; label: string; every: string }> = {
  weekly: { min: 6, max: 8, label: "Weekly", every: "every 7 days" },
  monthly: { min: 26, max: 35, label: "Monthly", every: "every month" },
  quarterly: { min: 85, max: 95, label: "Every 3 months", every: "every 3 months" },
  annually: { min: 355, max: 375, label: "Yearly", every: "every year" },
};
const CADENCE_ORDER: readonly PatternCadence[] = ["weekly", "monthly", "quarterly", "annually"];

/** Words that say how money moved, not who it went to. */
const NOISE = new Set([
  "upi",
  "neft",
  "imps",
  "rtgs",
  "ach",
  "nach",
  "ecs",
  "pos",
  "ecom",
  "dr",
  "cr",
  "debit",
  "credit",
  "txn",
  "trf",
  "transfer",
  "ref",
  "no",
  "pay",
  "to",
  "from",
  "by",
  "via",
  "p2m",
  "p2a",
  "mb",
  "ib",
  "inb",
  "onl",
  "si",
  "mandate",
  "autopay",
  "the",
  "and",
]);
const MONTHS = new Set([
  "jan",
  "feb",
  "mar",
  "apr",
  "may",
  "jun",
  "jul",
  "aug",
  "sep",
  "sept",
  "oct",
  "nov",
  "dec",
  "january",
  "february",
  "march",
  "april",
  "june",
  "july",
  "august",
  "september",
  "october",
  "november",
  "december",
]);
/** Left out of display titles and of matching against existing records. */
const FILLER = new Set(["com", "in", "www", "pvt", "ltd", "limited", "private", "india", "co", "llp", "inc", "bill", "payment"]);
const ACRONYMS = new Set([
  "emi",
  "sip",
  "lic",
  "sbi",
  "hdfc",
  "icici",
  "axis",
  "act",
  "bsnl",
  "tneb",
  "bescom",
  "mseb",
  "ott",
  "jio",
  "idfc",
]);
const MAX_KEY_TOKENS = 3;

/**
 * The payee part of a bank narration, lowercased, without rails (UPI, NACH…),
 * reference numbers, dates or bank handles.
 * "UPI/NETFLIX COM/412345678901/Pay" → "netflix com"; "NACH-DR-HDFC LTD EMI 123" → "hdfc ltd emi".
 */
export function merchantKey(title: string): string {
  const tokens = title
    .toLowerCase()
    // A UPI handle keeps its name and drops the bank: "netflix@icici" → "netflix".
    .replace(/([a-z0-9._-]+)@[a-z0-9.]+/g, "$1")
    .split(/[^a-z0-9]+/)
    .filter((t) => t.length > 1 && !/\d/.test(t) && !NOISE.has(t) && !MONTHS.has(t));
  return [...new Set(tokens)].slice(0, MAX_KEY_TOKENS).join(" ");
}

function significantTokens(text: string): string[] {
  return merchantKey(text)
    .split(" ")
    .filter((t) => t.length >= 3 && !FILLER.has(t));
}

function titleCase(word: string): string {
  return ACRONYMS.has(word) ? word.toUpperCase() : word.charAt(0).toUpperCase() + word.slice(1);
}

/** A readable name: the latest narration when it is already clean, otherwise the tidied merchant key. */
export function displayTitle(latestTitle: string, key: string): string {
  const clean = latestTitle.trim();
  if (clean.length > 0 && clean.length <= 40 && !/[\d/@|]/.test(clean)) {
    return clean === clean.toUpperCase() ? clean.toLowerCase().split(/\s+/).map(titleCase).join(" ") : clean;
  }
  const words = key.split(" ").filter((w) => !FILLER.has(w));
  return (words.length ? words : key.split(" ")).map(titleCase).join(" ") || "Regular payment";
}

const KIND_WORDS: ReadonlyArray<[CommitmentKind, readonly string[]]> = [
  ["loan_payment", ["emi", "loan", "nach", "ecs", "bajaj", "finance", "finserv"]],
  ["insurance", ["lic", "insurance", "policy", "premium", "assurance"]],
  ["rent", ["rent", "landlord", "nobroker", "housing"]],
  [
    "subscription",
    [
      "netflix",
      "prime",
      "amazon",
      "spotify",
      "hotstar",
      "jiocinema",
      "youtube",
      "apple",
      "google",
      "play",
      "zee",
      "sonyliv",
      "gym",
      "cult",
      "fitness",
      "ott",
      "subscription",
    ],
  ],
  [
    "bills",
    [
      "electricity",
      "eb",
      "tneb",
      "bescom",
      "mseb",
      "tata",
      "power",
      "airtel",
      "jio",
      "vi",
      "vodafone",
      "bsnl",
      "broadband",
      "fibernet",
      "fiber",
      "act",
      "gas",
      "water",
      "dth",
      "postpaid",
      "recharge",
    ],
  ],
];

function wordsOf(title: string): Set<string> {
  return new Set(
    title
      .toLowerCase()
      .split(/[^a-z0-9]+/)
      .filter(Boolean),
  );
}

/** Commitment kind from the narration's words; null when nothing matches. */
export function guessKind(title: string): CommitmentKind | null {
  const words = wordsOf(title);
  for (const [kind, list] of KIND_WORDS) if (list.some((w) => words.has(w))) return kind;
  return null;
}

/** Income type from the narration's words; null when nothing matches. */
export function guessIncomeType(title: string): IncomeType | null {
  const words = wordsOf(title);
  if (["sal", "salary", "payroll", "wages"].some((w) => words.has(w))) return "salary";
  if (["int", "interest"].some((w) => words.has(w))) return "interest";
  if (["dividend", "div"].some((w) => words.has(w))) return "dividends";
  if (words.has("rent")) return "rental";
  return null;
}

/**
 * How far an amount may stray from the median and still count. Bills vary
 * month to month; salaries move with leave and bonuses; a named commitment may
 * change price; anything else must be a fixed amount to look like a
 * commitment rather than everyday shopping at the same shop.
 */
export function amountTolerance(direction: "in" | "out", kind: CommitmentKind | null): number {
  if (direction === "in") return 0.25;
  if (kind === "bills") return 0.3;
  if (kind) return 0.15;
  return 0.05;
}

function median(values: readonly number[]): number {
  const s = [...values].sort((a, b) => a - b);
  const mid = Math.floor(s.length / 2);
  return s.length % 2 ? s[mid]! : Math.round((s[mid - 1]! + s[mid]!) / 2);
}

function mostCommon(values: ReadonlyArray<string | null>): string | null {
  const counts = new Map<string, number>();
  for (const v of values) if (v) counts.set(v, (counts.get(v) ?? 0) + 1);
  let best: string | null = null;
  let bestCount = 0;
  for (const [v, c] of counts) {
    if (c > bestCount) {
      best = v;
      bestCount = c;
    }
  }
  return best;
}

function advance(date: IsoDate, cadence: PatternCadence): IsoDate {
  switch (cadence) {
    case "weekly":
      return addDays(date, 7);
    case "monthly":
      return addMonths(date, 1);
    case "quarterly":
      return addMonths(date, 3);
    case "annually":
      return addMonths(date, 12);
  }
}

/** The next date after the last one, moved forward until it is today or later. */
export function nextDue(last: IsoDate, cadence: PatternCadence, today: IsoDate): IsoDate {
  let next = advance(last, cadence);
  // Each step is computed from the last payment, so month ends don't drift (31 Jan → 28 Feb → 31 Mar).
  for (let step = 2; next < today && step < 1000; step += 1) {
    next =
      cadence === "weekly"
        ? addDays(last, 7 * step)
        : addMonths(last, step * (cadence === "monthly" ? 1 : cadence === "quarterly" ? 3 : 12));
  }
  return next;
}

/**
 * The schedule that explains every gap between dates: each gap is one period,
 * or (at most once) two periods for a missed payment. null when none fits.
 */
export function detectCadence(dates: readonly IsoDate[]): { cadence: PatternCadence; missed: number; medianGap: number } | null {
  if (dates.length < 3) return null;
  const gaps = dates.slice(1).map((d, i) => daysBetween(dates[i]!, d));
  const medianGap = median(gaps);
  for (const cadence of CADENCE_ORDER) {
    const { min, max } = CADENCES[cadence];
    if (medianGap < min || medianGap > max) continue;
    let missed = 0;
    let fits = true;
    for (const g of gaps) {
      if (g >= min && g <= max) continue;
      if (g >= 2 * min && g <= 2 * max) {
        missed += 1;
        continue;
      }
      fits = false;
      break;
    }
    if (fits && missed <= 1) return { cadence, missed, medianGap };
  }
  return null;
}

/**
 * A pattern has ended once its last payment is this many days old. Generous
 * for short cycles, because statements are often imported weeks after they
 * end; allows two missed weeks or months, or half a quarter or year.
 */
export function staleAfterDays(cadence: PatternCadence): number {
  const { max } = CADENCES[cadence];
  return cadence === "weekly" || cadence === "monthly" ? 3 * max : Math.round(1.5 * max);
}

interface Occurrence {
  date: IsoDate;
  amountMinor: number;
}

function overlaps(a: readonly string[], b: readonly string[]): boolean {
  const set = new Set(a);
  return b.some((t) => set.has(t));
}

function nearDay(a: IsoDate, b: IsoDate): boolean {
  const da = dateParts(a).day;
  const db = dateParts(b).day;
  const diff = Math.abs(da - db);
  return Math.min(diff, 31 - diff) <= 3;
}

function similarAmount(a: number, b: number): boolean {
  return Math.abs(a - b) <= 0.15 * Math.max(a, b);
}

/** True when an active commitment or income source already stands for this pattern. */
function alreadyCovered(
  s: Pick<RecurringSuggestion, "direction" | "amountMinor" | "merchantKey" | "lastDate" | "title">,
  rules: readonly RecurringRule[],
  incomeSources: readonly IncomeSource[],
): boolean {
  const tokens = significantTokens(`${s.merchantKey} ${s.title}`);
  if (s.direction === "out") {
    return rules.some(
      (r) =>
        r.status === "active" &&
        r.transactionType === "expense" &&
        similarAmount(r.amountMinor, s.amountMinor) &&
        (overlaps(tokens, significantTokens(r.title)) || nearDay(r.nextDueDate, s.lastDate)),
    );
  }
  return incomeSources.some(
    (src) =>
      src.isActive &&
      similarAmount(src.netAmountMinor, s.amountMinor) &&
      (overlaps(tokens, significantTokens(src.name)) || (src.nextExpectedDate !== null && nearDay(src.nextExpectedDate, s.lastDate))),
  );
}

export interface DetectOptions {
  currency?: string;
  /** Suggestion ids the user dismissed. */
  dismissed?: ReadonlySet<string>;
}

/**
 * Suggestions for repeating money movements that aren't recorded as a
 * commitment or income source yet, most confident and largest first.
 */
export function detectRecurringPatterns(
  transactions: readonly Transaction[],
  rules: readonly RecurringRule[],
  incomeSources: readonly IncomeSource[],
  today: IsoDate,
  options: DetectOptions = {},
): RecurringSuggestion[] {
  const currency = options.currency ?? "INR";
  const groups = new Map<string, Transaction[]>();
  for (const t of transactions) {
    if (t.deleted || t.status !== "posted" || t.date > today) continue;
    if (t.type !== "income" && t.type !== "expense") continue;
    // Already tied to a commitment or an income source.
    if (t.source === "recurring" || t.incomeSourceId) continue;
    const key = merchantKey(t.title);
    if (!key) continue;
    const id = `${t.type === "income" ? "in" : "out"}:${key}`;
    const list = groups.get(id);
    if (list) list.push(t);
    else groups.set(id, [t]);
  }

  const found: RecurringSuggestion[] = [];
  for (const [id, list] of groups) {
    const direction = id.startsWith("in:") ? "in" : "out";
    const key = id.slice(direction === "in" ? 3 : 4);
    const byDate = new Map<IsoDate, number>();
    for (const t of list) byDate.set(t.date, (byDate.get(t.date) ?? 0) + t.amountMinor);
    const occurrences: Occurrence[] = [...byDate]
      .map(([date, amountMinor]) => ({ date, amountMinor }))
      .sort((a, b) => (a.date < b.date ? -1 : 1));
    if (occurrences.length < 3) continue;

    const cadence = detectCadence(occurrences.map((o) => o.date));
    if (!cadence) continue;
    const last = occurrences[occurrences.length - 1]!;
    if (daysBetween(last.date, today) > staleAfterDays(cadence.cadence)) continue;

    const latest = [...list].sort((a, b) => (a.date < b.date ? 1 : -1))[0]!;
    const kind = direction === "out" ? (guessKind(`${key} ${latest.title}`) ?? null) : null;
    const amountMinor = median(occurrences.map((o) => o.amountMinor));
    const tolerance = amountTolerance(direction, kind);
    const outliers = occurrences.filter((o) => Math.abs(o.amountMinor - amountMinor) > tolerance * amountMinor).length;
    if (outliers > (occurrences.length >= 5 ? 1 : 0)) continue;

    const spread = Math.max(...occurrences.map((o) => Math.abs(o.amountMinor - amountMinor))) / amountMinor;
    const confidence = occurrences.length >= 4 && cadence.missed === 0 && outliers === 0 && spread <= 0.02 ? "high" : "medium";
    const title = displayTitle(latest.title, key);
    const money = (m: number) => formatMoney(m, currency, { trimZeroFraction: true });
    const verb = direction === "in" ? "Received" : "Paid";

    found.push({
      id,
      merchantKey: key,
      title,
      direction,
      kind: direction === "out" ? (kind ?? "other") : null,
      incomeType: direction === "in" ? (guessIncomeType(`${key} ${latest.title}`) ?? null) : null,
      amountMinor,
      frequency: cadence.cadence,
      nextDueDate: nextDue(last.date, cadence.cadence, today),
      occurrences: occurrences.length,
      firstDate: occurrences[0]!.date,
      lastDate: last.date,
      missed: cadence.missed,
      confidence,
      accountId: mostCommon(list.map((t) => t.accountId)),
      categoryId: mostCommon(list.map((t) => t.categoryId)),
      slip: {
        title: `${title}, repeating`,
        formula: `${verb} ${occurrences.length} times, about ${CADENCES[cadence.cadence].every}; the suggested amount is the median`,
        lines: [
          ...occurrences.slice(-6).map((o) => ({ op: "" as const, label: formatDate(o.date), minor: o.amountMinor })),
          { op: "=" as const, label: "Median", minor: amountMinor },
        ],
        basis: [
          `${verb} ${occurrences.length} times from ${formatDate(occurrences[0]!.date)} to ${formatDate(last.date)}; typical gap ${cadence.medianGap} days${cadence.missed ? `, one ${cadence.cadence === "weekly" ? "week" : "period"} skipped` : ""}.`,
          `Amounts within ${Math.round(tolerance * 100)}% of the median ${money(amountMinor)} count${outliers ? `; ${outliers} payment differed more` : ""}.`,
          "Found by fixed rules from your transactions. Not AI.",
        ],
      },
    });
  }

  // The largest regular monthly credit with no clearer label is most likely the salary.
  const unlabelledIncome = found.filter((s) => s.direction === "in" && s.incomeType === null && s.frequency === "monthly");
  if (unlabelledIncome.length && !incomeSources.some((s) => s.isActive && s.incomeType === "salary")) {
    const top = unlabelledIncome.reduce((a, b) => (b.amountMinor > a.amountMinor ? b : a));
    top.incomeType = "salary";
  }
  for (const s of found) if (s.direction === "in" && s.incomeType === null) s.incomeType = "other";

  const dismissed = options.dismissed ?? new Set<string>();
  return found
    .filter((s) => !dismissed.has(s.id) && !alreadyCovered(s, rules, incomeSources))
    .sort((a, b) =>
      a.confidence === b.confidence ? b.amountMinor - a.amountMinor || a.title.localeCompare(b.title) : a.confidence === "high" ? -1 : 1,
    );
}
