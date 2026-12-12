/**
 * Text handling for Ask FinSight: normalising a question, typo-tolerant word
 * matching and the fixed synonym lists. Pure; no AI, no network.
 */

/** Everyday words in Tamil/Hindi written in English letters, mapped to the words the rules know. */
const PHRASES: ReadonlyArray<[RegExp, string]> = [
  [/\b(evlo|evvalavu|evvalo|yevlo|kitna|kitne|kitni)\b/g, "how much"],
  [/\b(selavu|selavu panna|kharcha|kharch|kharche)\b/g, "spent"],
  [/\b(sambalam|sambhalam|tankha|tankhwa|pagar)\b/g, "salary"],
  [/\b(kadan|karza|karz)\b/g, "debt"],
  [/\b(semippu|bachat)\b/g, "savings"],
  [/\bhow many rupees\b/g, "how much"],
  [/\bspend(ed)?\b/g, "spent"],
];

/** Lowercase, ₹ kept as a word, punctuation dropped (but not inside numbers or dates). */
export function normalise(question: string): string {
  let q = question
    .toLowerCase()
    .replace(/[’']/g, "")
    .replace(/₹/g, " ₹")
    .replace(/[–—]/g, "-")
    // commas go, except inside numbers ("5,000", "1,23,456")
    .replace(/(?<!\d),|,(?!\d)/g, " ")
    .replace(/[?!;:()"“”]/g, " ")
    // a full stop that ends a word, not one inside 2.5 or 1.11.2026
    .replace(/\.(?!\d)/g, " ")
    .replace(/\s+/g, " ")
    .trim();
  for (const [re, to] of PHRASES) q = q.replace(re, to);
  return q.replace(/\s+/g, " ").trim();
}

export function tokens(text: string): string[] {
  return text.split(/[^a-z0-9₹%]+/).filter(Boolean);
}

/** Damerau–Levenshtein (optimal string alignment) distance, stopping early above `max`. */
export function editDistance(a: string, b: string, max = 2): number {
  if (a === b) return 0;
  if (Math.abs(a.length - b.length) > max) return max + 1;
  const rows: number[][] = [];
  for (let i = 0; i <= a.length; i++) rows.push([i, ...Array<number>(b.length).fill(0)]);
  for (let j = 0; j <= b.length; j++) rows[0]![j] = j;
  for (let i = 1; i <= a.length; i++) {
    let rowMin = Infinity;
    for (let j = 1; j <= b.length; j++) {
      const cost = a[i - 1] === b[j - 1] ? 0 : 1;
      let v = Math.min(rows[i - 1]![j]! + 1, rows[i]![j - 1]! + 1, rows[i - 1]![j - 1]! + cost);
      if (i > 1 && j > 1 && a[i - 1] === b[j - 2] && a[i - 2] === b[j - 1]) v = Math.min(v, rows[i - 2]![j - 2]! + 1);
      rows[i]![j] = v;
      rowMin = Math.min(rowMin, v);
    }
    if (rowMin > max) return max + 1;
  }
  return rows[a.length]![b.length]!;
}

/** Allowed typos: none under 4 letters, one from 4, two from 8. */
export function typoBudget(word: string): number {
  return word.length >= 8 ? 2 : word.length >= 4 ? 1 : 0;
}

function stem(word: string): string {
  if (word.length > 4 && word.endsWith("ies")) return `${word.slice(0, -3)}y`;
  if (word.length > 3 && word.endsWith("s") && !word.endsWith("ss")) return word.slice(0, -1);
  return word;
}

/** Same word, allowing plurals and small typos ("restaurent" = "restaurant"). */
export function sameWord(asked: string, known: string): boolean {
  if (asked === known) return true;
  const a = stem(asked);
  const k = stem(known);
  if (a === k) return true;
  const budget = Math.min(typoBudget(a), typoBudget(k));
  return budget > 0 && editDistance(a, k, budget) <= budget;
}

/** Words that carry no meaning for matching names. */
export const STOPWORDS = new Set([
  "a",
  "an",
  "the",
  "i",
  "me",
  "my",
  "mine",
  "we",
  "our",
  "you",
  "your",
  "is",
  "am",
  "are",
  "was",
  "were",
  "be",
  "been",
  "do",
  "did",
  "does",
  "have",
  "has",
  "had",
  "on",
  "in",
  "at",
  "to",
  "for",
  "of",
  "from",
  "by",
  "with",
  "and",
  "or",
  "how",
  "much",
  "many",
  "what",
  "when",
  "which",
  "who",
  "where",
  "why",
  "show",
  "tell",
  "list",
  "find",
  "give",
  "this",
  "that",
  "these",
  "those",
  "last",
  "next",
  "month",
  "months",
  "week",
  "weeks",
  "year",
  "years",
  "day",
  "days",
  "spent",
  "spend",
  "spending",
  "paid",
  "pay",
  "cost",
  "costs",
  "about",
  "it",
  "so",
  "far",
  "till",
  "until",
  "since",
  "between",
  "all",
  "total",
  "any",
  "can",
  "will",
  "would",
  "should",
  "if",
  "per",
  "each",
  "every",
  "than",
  "more",
  "less",
  "over",
  "under",
  "above",
  "below",
  "up",
  "down",
  "going",
  "get",
  "got",
  "money",
  "rs",
  "inr",
  "₹",
  "please",
  "now",
  "today",
  "yesterday",
  "so",
  "far",
  "vs",
  "versus",
  "compared",
  "compare",
  "be",
  "there",
  "anything",
  "some",
]);

/** Generic words in payee names that never identify the payee on their own. */
export const GENERIC_NAME_WORDS = new Set([
  "com",
  "in",
  "india",
  "pvt",
  "ltd",
  "private",
  "limited",
  "the",
  "and",
  "payment",
  "payments",
  "pay",
  "upi",
  "order",
  "orders",
  "online",
  "services",
  "service",
  "technologies",
  "store",
  "bill",
  "bills",
  "transfer",
  "sent",
  "to",
  "from",
  "account",
  "card",
  "bank",
  "co",
  "llp",
  "inc",
  "&",
  "·",
  "out",
  "with",
  "and",
]);

/**
 * Everyday words → the default category names they mean, most specific first.
 * A word only falls back to a category when it isn't already the name of
 * something in the user's own records (a payee, an account, a goal…).
 */
export const CATEGORY_SYNONYMS: Record<string, readonly string[]> = {
  food: ["food"],
  eating: ["food"],
  eat: ["food"],
  dining: ["restaurant", "food"],
  restaurant: ["restaurant", "food"],
  restaurants: ["restaurant", "food"],
  hotel: ["restaurant", "food"],
  dinner: ["restaurant", "food"],
  lunch: ["restaurant", "food"],
  swiggy: ["ordering food", "food"],
  zomato: ["ordering food", "food"],
  takeaway: ["ordering food", "food"],
  delivery: ["ordering food", "food"],
  grocery: ["groceries", "food"],
  groceries: ["groceries", "food"],
  bigbasket: ["groceries", "food"],
  zepto: ["groceries", "food"],
  blinkit: ["groceries", "food"],
  instamart: ["groceries", "food"],
  dmart: ["groceries", "food"],
  vegetables: ["groceries", "food"],
  travel: ["transportation"],
  transport: ["transportation"],
  commute: ["transportation"],
  uber: ["cab", "transportation"],
  ola: ["cab", "transportation"],
  rapido: ["cab", "transportation"],
  cab: ["cab", "transportation"],
  cabs: ["cab", "transportation"],
  taxi: ["cab", "transportation"],
  auto: ["cab", "transportation"],
  petrol: ["fuel", "transportation"],
  diesel: ["fuel", "transportation"],
  fuel: ["fuel", "transportation"],
  metro: ["public transportation", "transportation"],
  bus: ["public transportation", "transportation"],
  train: ["public transportation", "transportation"],
  irctc: ["public transportation", "transportation"],
  shopping: ["shopping", "lifestyle"],
  amazon: ["shopping", "lifestyle"],
  flipkart: ["shopping", "lifestyle"],
  myntra: ["shopping", "lifestyle"],
  ajio: ["shopping", "lifestyle"],
  meesho: ["shopping", "lifestyle"],
  clothes: ["shopping", "lifestyle"],
  movie: ["entertainment", "lifestyle"],
  movies: ["entertainment", "lifestyle"],
  pvr: ["entertainment", "lifestyle"],
  bookmyshow: ["entertainment", "lifestyle"],
  netflix: ["subscriptions", "lifestyle"],
  hotstar: ["subscriptions", "lifestyle"],
  spotify: ["subscriptions", "lifestyle"],
  prime: ["subscriptions", "lifestyle"],
  youtube: ["subscriptions", "lifestyle"],
  ott: ["subscriptions", "lifestyle"],
  electricity: ["utilities", "housing"],
  eb: ["utilities", "housing"],
  tneb: ["utilities", "housing"],
  bescom: ["utilities", "housing"],
  power: ["utilities", "housing"],
  water: ["utilities", "housing"],
  gas: ["utilities", "housing"],
  broadband: ["utilities", "housing"],
  wifi: ["utilities", "housing"],
  internet: ["utilities", "housing"],
  jio: ["utilities", "housing"],
  airtel: ["utilities", "housing"],
  recharge: ["utilities", "housing"],
  utilities: ["utilities", "housing"],
  rent: ["rent", "housing"],
  house: ["housing"],
  medicine: ["healthcare", "personal"],
  medicines: ["healthcare", "personal"],
  pharmacy: ["healthcare", "personal"],
  doctor: ["healthcare", "personal"],
  hospital: ["healthcare", "personal"],
  clinic: ["healthcare", "personal"],
  medical: ["healthcare", "personal"],
  parents: ["parents", "family"],
  amma: ["parents", "family"],
  appa: ["parents", "family"],
  family: ["family"],
  gym: ["fitness", "personal"],
  fitness: ["fitness", "personal"],
  salary: ["salary"],
  freelance: ["freelance"],
  insurance: ["insurance", "financial"],
  interest: ["loan interest", "financial"],
  fees: ["education", "personal"],
  school: ["education", "personal"],
  college: ["education", "personal"],
  course: ["education", "personal"],
};
