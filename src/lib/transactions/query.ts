/**
 * Transaction search, filters, sorting and pagination (PRD §8.3).
 * Filters travel in the URL, so a filtered view can be bookmarked or shared
 * with yourself, and the expense chart can link straight to "Food in March".
 */
import { z } from "zod";
import { descendantsOf, type CategoryNode } from "@/lib/calculations/categories";
import type { Transaction } from "@/lib/data/rows";
import { type IsoDate, isIsoDate } from "@/lib/finance/dates";

export const PAGE_SIZES = [25, 50, 100] as const;
export const SORT_FIELDS = ["date", "amount", "title"] as const;

const first = (v: unknown) => (Array.isArray(v) ? v[0] : v);
const optionalText = z.preprocess(first, z.string().trim().max(120).optional().catch(undefined));
const optionalDate = z.preprocess(
  first,
  z
    .string()
    .optional()
    .transform((v) => (v && isIsoDate(v) ? (v as IsoDate) : undefined)),
);

export const transactionFiltersSchema = z.object({
  q: optionalText,
  type: z.preprocess(first, z.enum(["income", "expense", "transfer", "refund", "adjustment"]).optional().catch(undefined)),
  status: z.preprocess(first, z.enum(["posted", "pending"]).optional().catch(undefined)),
  account: z.preprocess(first, z.string().max(64).optional().catch(undefined)),
  category: z.preprocess(first, z.string().max(64).optional().catch(undefined)),
  from: optionalDate,
  to: optionalDate,
  tag: optionalText,
  batch: z.preprocess(first, z.string().max(64).optional().catch(undefined)),
  sort: z.preprocess(first, z.enum(SORT_FIELDS).catch("date")).default("date"),
  dir: z.preprocess(first, z.enum(["asc", "desc"]).catch("desc")).default("desc"),
  page: z.preprocess(first, z.coerce.number().int().min(1).max(100_000).catch(1)).default(1),
  size: z.preprocess(first, z.coerce.number().int().catch(25)).transform((v) => ((PAGE_SIZES as readonly number[]).includes(v) ? v : 25)),
});

export type TransactionFilters = z.infer<typeof transactionFiltersSchema>;

export function parseTransactionFilters(params: Record<string, string | string[] | undefined>): TransactionFilters {
  return transactionFiltersSchema.parse(params);
}

export function hasActiveFilters(f: TransactionFilters): boolean {
  return Boolean(f.q || f.type || f.status || f.account || f.category || f.from || f.to || f.tag || f.batch);
}

export interface TransactionPage {
  rows: Transaction[];
  total: number;
  page: number;
  pages: number;
  size: number;
  /** Every match, unpaginated (for totals and export). */
  matches: Transaction[];
}

function normalise(s: string): string {
  return s.toLocaleLowerCase("en-IN").normalize("NFKD");
}

export function filterTransactions(
  transactions: readonly Transaction[],
  f: TransactionFilters,
  categories: readonly CategoryNode[],
): Transaction[] {
  const q = f.q ? normalise(f.q) : null;
  const scope = f.category === "uncategorised" ? null : f.category ? descendantsOf(f.category, categories) : null;
  return transactions.filter((t) => {
    if (t.deleted) return false;
    if (f.type && t.type !== f.type) return false;
    if (f.status && t.status !== f.status) return false;
    if (f.account && t.accountId !== f.account) return false;
    if (f.category === "uncategorised" && t.categoryId) return false;
    if (scope && (!t.categoryId || !scope.has(t.categoryId))) return false;
    if (f.from && t.date < f.from) return false;
    if (f.to && t.date > f.to) return false;
    if (f.batch && t.importBatchId !== f.batch) return false;
    if (f.tag && !t.tags.some((tag) => normalise(tag) === normalise(f.tag!))) return false;
    if (q) {
      const hay = normalise([t.title, t.notes ?? "", t.externalReference ?? "", ...t.tags].join(" "));
      if (!hay.includes(q)) return false;
    }
    return true;
  });
}

export function sortTransactions(rows: Transaction[], sort: TransactionFilters["sort"], dir: TransactionFilters["dir"]): Transaction[] {
  const sign = dir === "asc" ? 1 : -1;
  return rows.sort((a, b) => {
    let c = 0;
    if (sort === "amount") c = a.amountMinor - b.amountMinor;
    else if (sort === "title") c = a.title.localeCompare(b.title, "en-IN", { sensitivity: "base" });
    if (c === 0) c = a.date < b.date ? -1 : a.date > b.date ? 1 : 0;
    if (c === 0) c = a.createdAt < b.createdAt ? -1 : a.createdAt > b.createdAt ? 1 : a.id.localeCompare(b.id);
    return c * sign;
  });
}

export function queryTransactions(
  transactions: readonly Transaction[],
  f: TransactionFilters,
  categories: readonly CategoryNode[],
): TransactionPage {
  const matches = sortTransactions(filterTransactions(transactions, f, categories), f.sort, f.dir);
  const pages = Math.max(Math.ceil(matches.length / f.size), 1);
  const page = Math.min(f.page, pages);
  return { rows: matches.slice((page - 1) * f.size, page * f.size), total: matches.length, page, pages, size: f.size, matches };
}

/** Search params for a filter set (drops defaults). */
export function filtersToParams(f: Partial<TransactionFilters>): URLSearchParams {
  const p = new URLSearchParams();
  for (const [k, v] of Object.entries(f)) {
    if (v === undefined || v === null || v === "") continue;
    if (k === "sort" && v === "date") continue;
    if (k === "dir" && v === "desc") continue;
    if (k === "page" && v === 1) continue;
    if (k === "size" && v === 25) continue;
    p.set(k, String(v));
  }
  return p;
}
