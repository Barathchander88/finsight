/**
 * Ratios and percentages without floating-point drift.
 *
 * A ratio is reported in basis points (1 bp = 0.01%) computed with BigInt and
 * round-half-to-even, so 1/3 is exactly 3333 bp every time. Division by zero
 * returns an explicit "unavailable" state instead of NaN or Infinity.
 *
 * See docs/CALCULATIONS.md §2.
 */
import { assertMinor } from "./money";

export type Ratio = { available: true; basisPoints: number } | { available: false; reason: "zero-denominator" | "negative-denominator" };

function divRoundHalfEven(numerator: bigint, denominator: bigint): bigint {
  const negative = numerator < BigInt(0) !== denominator < BigInt(0);
  const n = numerator < BigInt(0) ? -numerator : numerator;
  const d = denominator < BigInt(0) ? -denominator : denominator;
  let q = n / d;
  const r = n % d;
  const twice = r * BigInt(2);
  if (twice > d || (twice === d && q % BigInt(2) === BigInt(1))) q += BigInt(1);
  return negative ? -q : q;
}

/** numerator / denominator × 100%, in basis points. */
export function ratio(numerator: number, denominator: number): Ratio {
  assertMinor(numerator, "numerator");
  assertMinor(denominator, "denominator");
  if (denominator === 0) return { available: false, reason: "zero-denominator" };
  if (denominator < 0) return { available: false, reason: "negative-denominator" };
  const bp = divRoundHalfEven(BigInt(numerator) * BigInt(10_000), BigInt(denominator));
  return { available: true, basisPoints: Number(bp) };
}

/** Relative change from previous to current, in basis points. */
export function percentChange(current: number, previous: number): Ratio {
  assertMinor(current, "current");
  assertMinor(previous, "previous");
  if (previous === 0) return { available: false, reason: "zero-denominator" };
  const delta = BigInt(current) - BigInt(previous);
  const base = previous < 0 ? -BigInt(previous) : BigInt(previous);
  return { available: true, basisPoints: Number(divRoundHalfEven(delta * BigInt(10_000), base)) };
}

/** 3333 → "33.3%"; digits is how many decimals to show (0–2). */
export function formatBasisPoints(basisPoints: number, digits = 1, signDisplay: "auto" | "always" = "auto"): string {
  if (!Number.isSafeInteger(basisPoints)) throw new Error("basisPoints must be an integer");
  const scale = 10 ** (2 - Math.min(Math.max(digits, 0), 2));
  const rounded = Number(divRoundHalfEven(BigInt(basisPoints), BigInt(scale)));
  const negative = rounded < 0;
  const abs = Math.abs(rounded);
  const divisor = 10 ** Math.min(Math.max(digits, 0), 2);
  const whole = Math.trunc(abs / divisor);
  const frac = abs % divisor;
  const body = digits > 0 ? `${whole}.${String(frac).padStart(digits, "0")}` : `${whole}`;
  const sign = negative ? "−" : signDisplay === "always" && rounded > 0 ? "+" : "";
  return `${sign}${body}%`;
}

export function formatRatio(value: Ratio, digits = 1, signDisplay: "auto" | "always" = "auto"): string | null {
  return value.available ? formatBasisPoints(value.basisPoints, digits, signDisplay) : null;
}

/**
 * Ceiling division for money: the smallest whole minor amount that, repeated
 * `parts` times, reaches the total. Used for "save ₹X per month" so the user
 * never falls short by a paisa.
 */
export function ceilDivMinor(total: number, parts: number): number {
  assertMinor(total, "total");
  if (!Number.isSafeInteger(parts) || parts <= 0) throw new Error("parts must be a positive integer");
  if (total <= 0) return 0;
  return Number((BigInt(total) + BigInt(parts) - BigInt(1)) / BigInt(parts));
}
