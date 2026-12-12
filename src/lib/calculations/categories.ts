/**
 * Spending by category (PRD §6.3, §8.4, §15).
 *
 * Spending in a category = posted expenses − posted refunds tagged with it,
 * within the range. A parent category rolls up its sub-categories. Entries
 * with no category are reported as "Uncategorised" rather than dropped, so the
 * breakdown always adds up to total expenses.
 */
import { type DateRange, inRange } from "@/lib/finance/dates";
import { sumMinor } from "@/lib/finance/money";
import { type Ratio, ratio } from "@/lib/finance/ratio";
import type { LedgerEntryInput } from "./types";

export interface CategoryNode {
  id: string;
  name: string;
  type: "expense" | "income";
  parentId: string | null;
  colour: string | null;
  isArchived?: boolean;
}

export const UNCATEGORISED_ID = "uncategorised";

/** Top-level category for any category id (itself when it has no parent). */
export function rootOf(categoryId: string | null, byId: ReadonlyMap<string, CategoryNode>): string | null {
  if (!categoryId) return null;
  let node = byId.get(categoryId);
  const seen = new Set<string>();
  while (node?.parentId && !seen.has(node.id)) {
    seen.add(node.id);
    const parent = byId.get(node.parentId);
    if (!parent) break;
    node = parent;
  }
  return node?.id ?? null;
}

/** A category and every category beneath it. */
export function descendantsOf(categoryId: string, categories: readonly CategoryNode[]): Set<string> {
  const out = new Set<string>([categoryId]);
  let grew = true;
  while (grew) {
    grew = false;
    for (const c of categories) {
      if (c.parentId && out.has(c.parentId) && !out.has(c.id)) {
        out.add(c.id);
        grew = true;
      }
    }
  }
  return out;
}

/** Signed spending effect of one entry: expense +amount, refund −amount, else 0. */
export function spendingEffect(entry: LedgerEntryInput): number {
  if (entry.deleted || entry.status !== "posted") return 0;
  if (entry.type === "expense") return entry.amountMinor;
  if (entry.type === "refund") return -entry.amountMinor;
  return 0;
}

export interface CategorySpend {
  categoryId: string;
  name: string;
  colour: string | null;
  spentMinor: number;
  share: Ratio;
  /** Sub-category totals, largest first (top-level rows only). */
  children: Array<{ categoryId: string; name: string; spentMinor: number }>;
  entryCount: number;
}

export interface CategoryBreakdown {
  totalMinor: number;
  rows: CategorySpend[];
}

/** Spending per top-level category in the range, largest first. */
export function spendingByCategory(
  entries: readonly LedgerEntryInput[],
  categories: readonly CategoryNode[],
  range: DateRange,
): CategoryBreakdown {
  const byId = new Map(categories.map((c) => [c.id, c]));
  const top = new Map<string, { amounts: number[]; children: Map<string, number[]>; count: number }>();

  for (const entry of entries) {
    const effect = spendingEffect(entry);
    if (effect === 0 || !inRange(entry.date, range)) continue;
    const root = rootOf(entry.categoryId, byId) ?? UNCATEGORISED_ID;
    const bucket = top.get(root) ?? { amounts: [] as number[], children: new Map<string, number[]>(), count: 0 };
    bucket.amounts.push(effect);
    bucket.count += 1;
    if (entry.categoryId && entry.categoryId !== root) {
      const list = bucket.children.get(entry.categoryId) ?? [];
      list.push(effect);
      bucket.children.set(entry.categoryId, list);
    }
    top.set(root, bucket);
  }

  const rows = [...top.entries()].map(([id, bucket]) => {
    const node = byId.get(id);
    return {
      categoryId: id,
      name: node?.name ?? "Uncategorised",
      colour: node?.colour ?? null,
      spentMinor: sumMinor(bucket.amounts),
      entryCount: bucket.count,
      children: [...bucket.children.entries()]
        .map(([childId, amounts]) => ({ categoryId: childId, name: byId.get(childId)?.name ?? "Unknown", spentMinor: sumMinor(amounts) }))
        .sort((a, b) => b.spentMinor - a.spentMinor),
    };
  });
  const totalMinor = sumMinor(rows.map((r) => r.spentMinor));
  return {
    totalMinor,
    rows: rows
      .map((r) => ({ ...r, share: ratio(r.spentMinor, totalMinor) }))
      .sort((a, b) => b.spentMinor - a.spentMinor || a.name.localeCompare(b.name)),
  };
}

/** Spending in one category (and its sub-categories) in a range. null = all categories. */
export function spentIn(entries: readonly LedgerEntryInput[], categoryIds: ReadonlySet<string> | null, range: DateRange): number {
  const amounts: number[] = [];
  for (const entry of entries) {
    if (!inRange(entry.date, range)) continue;
    if (categoryIds && (!entry.categoryId || !categoryIds.has(entry.categoryId))) continue;
    const effect = spendingEffect(entry);
    if (effect !== 0) amounts.push(effect);
  }
  return sumMinor(amounts);
}
