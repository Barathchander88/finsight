/**
 * Running-balance check. Most statements print the balance after each row,
 * so replaying the rows proves the reader got every amount and direction
 * right. Lines that don't follow are reported, never corrected.
 *
 * Statements come oldest-first or newest-first, and card statements count
 * the balance owed (it rises when you spend), so all four combinations are
 * tried and the one with the fewest breaks is used. If even that one breaks
 * on many rows, the balance column isn't a running balance and the check is
 * reported as not possible rather than flooding the preview with warnings.
 */
import type { StatementRow, StatementTable } from "./table";

export interface BalanceCheck {
  status: "ok" | "mismatch" | "unchecked";
  order: "oldest-first" | "newest-first" | null;
  /** Lines of the normalised CSV (header is line 1) whose balance doesn't follow. */
  mismatchLines: number[];
  /** Pairs of neighbouring rows that were compared. */
  compared: number;
}

const TOLERANCE_MINOR = 1;

function signedOf(r: StatementRow): number {
  return r.inMinor - r.outMinor + r.signedMinor;
}

export function checkRunningBalance(table: Pick<StatementTable, "rows" | "openingBalanceMinor">): BalanceCheck {
  const rows = table.rows;
  const usable = rows.filter((r) => r.balanceMinor !== null && r.unreadable === null).length;
  if (usable < 2) return { status: "unchecked", order: null, mismatchLines: [], compared: 0 };

  type Candidate = { order: "oldest-first" | "newest-first"; direction: number; mismatchLines: number[]; compared: number };
  // When two readings fit equally well, prefer an account balance (not an amount owed)
  // and the order the dates run in.
  const datesDescending = rows[0]!.date > rows[rows.length - 1]!.date;
  const preferred = (c: Candidate) => (c.direction === 1 ? 0 : 2) + ((c.order === "newest-first") === datesDescending ? 0 : 1);
  const candidates: Candidate[] = [];
  for (const order of ["oldest-first", "newest-first"] as const) {
    for (const direction of [1, -1]) {
      const mismatchLines: number[] = [];
      let compared = 0;
      for (let i = 0; i < rows.length - 1; i += 1) {
        const a = rows[i]!;
        const b = rows[i + 1]!;
        if (a.balanceMinor === null || b.balanceMinor === null || a.unreadable || b.unreadable) continue;
        compared += 1;
        // Oldest-first: b's balance = a's balance + b's movement. Newest-first: a's = b's + a's movement.
        const ok =
          order === "oldest-first"
            ? Math.abs(b.balanceMinor - (a.balanceMinor + direction * signedOf(b))) <= TOLERANCE_MINOR
            : Math.abs(a.balanceMinor - (b.balanceMinor + direction * signedOf(a))) <= TOLERANCE_MINOR;
        if (!ok) mismatchLines.push((order === "oldest-first" ? i + 1 : i) + 2);
      }
      const first = rows[0]!;
      if (order === "oldest-first" && table.openingBalanceMinor !== null && first.balanceMinor !== null && !first.unreadable) {
        compared += 1;
        if (Math.abs(first.balanceMinor - (table.openingBalanceMinor + direction * signedOf(first))) > TOLERANCE_MINOR)
          mismatchLines.unshift(2);
      }
      candidates.push({ order, direction, mismatchLines, compared });
    }
  }
  candidates.sort((x, y) => x.mismatchLines.length - y.mismatchLines.length || preferred(x) - preferred(y));
  const best = candidates[0]!;
  if (best.compared === 0) return { status: "unchecked", order: null, mismatchLines: [], compared: 0 };
  if (best.mismatchLines.length > Math.max(2, Math.floor(best.compared * 0.3)))
    return { status: "unchecked", order: null, mismatchLines: [], compared: best.compared };
  return {
    status: best.mismatchLines.length ? "mismatch" : "ok",
    order: best.order,
    mismatchLines: [...new Set(best.mismatchLines)].sort((a, b) => a - b),
    compared: best.compared,
  };
}
