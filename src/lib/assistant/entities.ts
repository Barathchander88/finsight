/**
 * The names Ask FinSight can recognise in a question, built from the user's
 * own records: categories, payees, accounts, goals, debts, commitments and
 * income sources. Matching tolerates small typos and plurals.
 */
import { parseAmount } from "@/lib/ai/computed";
import { merchantKey } from "@/lib/insights/recurring-patterns";
import { addMonths, type IsoDate } from "@/lib/finance/dates";
import type { Workspace } from "@/lib/workspace/types";
import { CATEGORY_SYNONYMS, GENERIC_NAME_WORDS, sameWord, STOPWORDS, tokens } from "./text";

export type EntityKind = "category" | "merchant" | "account" | "goal" | "debt" | "commitment" | "income";

export interface Entity {
  kind: EntityKind;
  id: string;
  name: string;
  /** For merchants: the cleaned payee key transactions are matched on. */
  key?: string;
}

interface VocabEntry extends Entity {
  words: string[];
}

export interface Vocabulary {
  entries: VocabEntry[];
  categoriesByName: Map<string, { id: string; name: string }>;
}

/** How far back payee names are collected from. */
const MERCHANT_MONTHS = 18;

function significant(name: string): string[] {
  return tokens(name.toLowerCase()).filter((t) => t.length >= 2 && !/^\d+$/.test(t) && !STOPWORDS.has(t) && !GENERIC_NAME_WORDS.has(t));
}

export function buildVocabulary(w: Workspace): Vocabulary {
  const entries: VocabEntry[] = [];
  const push = (e: Entity, name = e.name) => {
    const words = significant(name);
    if (words.length) entries.push({ ...e, words });
  };
  const categoriesByName = new Map<string, { id: string; name: string }>();
  for (const c of w.categories) {
    if (c.isArchived) continue;
    categoriesByName.set(c.name.toLowerCase(), { id: c.id, name: c.name });
    push({ kind: "category", id: c.id, name: c.name });
  }
  for (const a of w.accounts) if (a.isActive) push({ kind: "account", id: a.id, name: a.name });
  for (const g of w.goals) if (g.status !== "archived") push({ kind: "goal", id: g.id, name: g.name });
  for (const d of w.liabilities) push({ kind: "debt", id: d.id, name: d.name });
  for (const r of w.rules) if (r.status !== "cancelled") push({ kind: "commitment", id: r.id, name: r.title });
  for (const s of w.incomeSources) push({ kind: "income", id: s.id, name: s.name });

  const since: IsoDate = addMonths(w.settings.today, -MERCHANT_MONTHS);
  const seen = new Map<string, string>();
  for (let i = w.transactions.length - 1; i >= 0 && seen.size < 2000; i--) {
    const t = w.transactions[i]!;
    if (t.deleted || t.date < since || t.type === "transfer" || t.type === "adjustment") continue;
    const key = merchantKey(t.title);
    if (key && !seen.has(key)) seen.set(key, t.title);
  }
  for (const [key, title] of seen) push({ kind: "merchant", id: key, name: tidy(title, key), key }, key);
  return { entries, categoriesByName };
}

/** Words that name what is being asked rather than a thing: never enough on their own for a partial match. */
const QUESTION_WORDS = new Set([
  "income",
  "expense",
  "expenses",
  "spent",
  "spending",
  "savings",
  "saving",
  "earned",
  "earning",
  "earnings",
  "money",
  "other",
  "total",
  "cash",
  "balance",
]);

/** A readable payee name for a transaction title ("UPI/NETFLIX COM/…" → "Netflix"). */
export function payeeName(title: string): string {
  const key = merchantKey(title);
  return key ? tidy(title, key) : title.trim();
}

function tidy(title: string, key: string): string {
  const clean = title.trim();
  if (clean.length <= 40 && !/[/@|]|\d{5,}/.test(clean)) return clean;
  const words = key.split(" ").filter((w) => !GENERIC_NAME_WORDS.has(w));
  return (words.length ? words : key.split(" ")).join(" ").replace(/\b[a-z]/g, (c) => c.toUpperCase());
}

export interface FoundEntity extends Entity {
  /** Question words this match used. */
  used: number[];
  /** Matched letters: longer, fuller matches win. */
  score: number;
  /** Came from the synonym list rather than a name in the records. */
  viaSynonym?: boolean;
}

/** Every recognised name, best first; at most one per kind+id. */
export function findEntities(q: string, vocab: Vocabulary): FoundEntity[] {
  const words = tokens(q);
  const out: FoundEntity[] = [];
  for (const e of vocab.entries) {
    const used: number[] = [];
    let letters = 0;
    for (const w of e.words) {
      const i = words.findIndex((qw, idx) => !used.includes(idx) && !STOPWORDS.has(qw) && sameWord(qw, w));
      if (i >= 0) {
        used.push(i);
        letters += w.length;
      }
    }
    if (used.length === 0) continue;
    const coverage = used.length / e.words.length;
    // A one-word match into a long payee name must be a distinctive word.
    const onlyQuestionWords = used.every((i) => QUESTION_WORDS.has(words[i]!));
    const enough = coverage === 1 || (!onlyQuestionWords && (used.length >= 2 || (coverage >= 0.5 && letters >= 4)));
    if (!enough) continue;
    const kindBonus = e.kind === "category" ? 0.3 : e.kind === "merchant" ? 0 : 0.2;
    out.push({ kind: e.kind, id: e.id, name: e.name, key: e.key, used, score: letters * coverage + kindBonus });
  }

  // Synonyms for words nothing in the records claimed.
  const claimed = new Set(out.flatMap((e) => e.used));
  words.forEach((w, i) => {
    if (claimed.has(i)) return;
    const targets = CATEGORY_SYNONYMS[w] ?? Object.entries(CATEGORY_SYNONYMS).find(([k]) => k.length >= 5 && sameWord(w, k))?.[1];
    if (!targets) return;
    for (const name of targets) {
      const c = vocab.categoriesByName.get(name);
      if (c) {
        out.push({ kind: "category", id: c.id, name: c.name, used: [i], score: w.length * 0.9, viaSynonym: true });
        break;
      }
    }
  });

  const best = new Map<string, FoundEntity>();
  for (const e of out) {
    const k = `${e.kind}:${e.id}`;
    const prev = best.get(k);
    if (!prev || e.score > prev.score) best.set(k, e);
  }
  return [...best.values()].sort((a, b) => b.score - a.score || a.name.localeCompare(b.name));
}

export function firstOf(found: readonly FoundEntity[], kind: EntityKind): FoundEntity | undefined {
  return found.find((e) => e.kind === kind);
}

export type AmountComparison = "over" | "under";

export interface AmountFilter {
  minor: number;
  comparison: AmountComparison | null;
}

/** "over ₹5,000", "below 2k", "₹1.5 lakh" → amount (paise) and direction. */
export function parseAmountFilter(q: string): AmountFilter | null {
  const minor = parseAmount(q);
  if (minor === null) return null;
  const comparison = /\b(over|above|more than|greater than|at least|bigger than|larger than|exceeding|>)\s*(₹|rs)?\s*\d/.test(q)
    ? "over"
    : /\b(under|below|less than|smaller than|at most|<)\s*(₹|rs)?\s*\d/.test(q)
      ? "under"
      : null;
  return { minor, comparison };
}

/** "20%", "20 percent", "by a fifth" → basis points (2000). */
export function parsePercentBp(q: string): number | null {
  const m = /(\d+(?:\.\d+)?)\s*(%|percent|per cent|pc)\b/.exec(q) ?? /(\d+(?:\.\d+)?)\s*%/.exec(q);
  if (m) {
    const bp = Math.round(Number(m[1]) * 100);
    return bp > 0 && bp <= 10_000 ? bp : null;
  }
  if (/\bhalf\b/.test(q)) return 5000;
  if (/\ba (third)\b/.test(q)) return 3333;
  if (/\ba (quarter|fourth)\b/.test(q)) return 2500;
  if (/\ba fifth\b/.test(q)) return 2000;
  return null;
}
