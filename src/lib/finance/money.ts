/**
 * Money primitives.
 *
 * Every authoritative amount in FinSight is an integer count of the currency's
 * minor unit (paise for INR, cents for USD, none for JPY). Amounts are never
 * floats. Conversions between human input and minor units go through string
 * manipulation and BigInt, never through `amount * 100`.
 *
 * See docs/CALCULATIONS.md §1.
 */

export const DEFAULT_CURRENCY = "INR";
export const DEFAULT_LOCALE = "en-IN";

/** Typographic minus (U+2212). Used for on-screen negatives. */
export const MINUS = "−";

export class MoneyError extends Error {
  constructor(message: string) {
    super(message);
    this.name = "MoneyError";
  }
}

export function isMinor(value: unknown): value is number {
  return typeof value === "number" && Number.isSafeInteger(value);
}

export function assertMinor(value: unknown, label = "amount"): asserts value is number {
  if (!isMinor(value)) {
    throw new MoneyError(`${label} must be a safe integer of minor units, got ${String(value)}`);
  }
}

const exponentCache = new Map<string, number>();

/** Number of minor-unit digits for an ISO 4217 currency (INR → 2, JPY → 0, KWD → 3). */
export function minorUnitExponent(currency: string): number {
  const code = currency.toUpperCase();
  const cached = exponentCache.get(code);
  if (cached !== undefined) return cached;
  let digits: number;
  try {
    digits = new Intl.NumberFormat("en", { style: "currency", currency: code }).resolvedOptions().maximumFractionDigits ?? 2;
  } catch {
    throw new MoneyError(`Unknown currency code: ${currency}`);
  }
  exponentCache.set(code, digits);
  return digits;
}

function pow10(exponent: number): bigint {
  return BigInt(10) ** BigInt(exponent);
}

/** Integer sum with an overflow guard. */
export function sumMinor(values: readonly number[]): number {
  let total = 0;
  for (const value of values) {
    assertMinor(value, "summand");
    total += value;
  }
  assertMinor(total, "sum");
  return total;
}

/** Integer multiplication (amount × count), e.g. 3 paydays × net salary. */
export function multiplyMinor(amount: number, count: number): number {
  assertMinor(amount);
  if (!Number.isSafeInteger(count)) throw new MoneyError(`count must be an integer, got ${count}`);
  const product = amount * count;
  assertMinor(product, "product");
  return product;
}

export type ParseResult = { ok: true; minor: number } | { ok: false; error: string };

export interface ParseOptions {
  allowNegative?: boolean;
  allowZero?: boolean;
}

/**
 * Parse a human-entered amount ("1,23,456.78", "₹ 500", "2500") into minor units.
 * Rejects more decimal places than the currency allows instead of rounding.
 */
export function parseMoney(input: string, currency: string = DEFAULT_CURRENCY, options: ParseOptions = {}): ParseResult {
  const { allowNegative = false, allowZero = true } = options;
  const exponent = minorUnitExponent(currency);

  const cleaned = input
    .trim()
    .replace(/[−‒–]/g, "-")
    .replace(/[₹$€£¥\s,]/g, "")
    .replace(/^(INR|USD|EUR|GBP|Rs\.?)/i, "");

  if (cleaned === "" || cleaned === "-") return { ok: false, error: "Enter an amount" };
  if (!/^-?\d+(\.\d*)?$/.test(cleaned)) return { ok: false, error: "Use digits only, like 25000 or 1,250.50" };

  const negative = cleaned.startsWith("-");
  if (negative && !allowNegative) return { ok: false, error: "Amount can't be negative" };

  const [intPart, fracPart = ""] = cleaned.replace("-", "").split(".");
  if (fracPart.length > exponent) {
    return {
      ok: false,
      error:
        exponent === 0 ? `${currency} amounts can't have decimals` : `Use at most ${exponent} decimal place${exponent === 1 ? "" : "s"}`,
    };
  }

  const magnitude = BigInt(intPart || "0") * pow10(exponent) + BigInt(fracPart.padEnd(exponent, "0") || "0");
  if (magnitude > BigInt(Number.MAX_SAFE_INTEGER)) return { ok: false, error: "That amount is too large" };

  const minor = Number(negative ? -magnitude : magnitude);
  if (minor === 0 && !allowZero) return { ok: false, error: "Amount must be more than zero" };
  return { ok: true, minor: minor === 0 ? 0 : minor };
}

/** Minor units → plain decimal string for inputs and CSV ("123456.78"). Exact. */
export function toDecimalString(minor: number, currency: string = DEFAULT_CURRENCY): string {
  assertMinor(minor);
  const exponent = minorUnitExponent(currency);
  const negative = minor < 0;
  const abs = BigInt(Math.abs(minor));
  const major = abs / pow10(exponent);
  const frac = abs % pow10(exponent);
  const body = exponent === 0 ? `${major}` : `${major}.${frac.toString().padStart(exponent, "0")}`;
  return negative ? `-${body}` : body;
}

export interface MoneyParts {
  negative: boolean;
  sign: string;
  symbol: string;
  /** Whether the symbol precedes the number in this locale. */
  symbolFirst: boolean;
  integer: string;
  decimal: string;
  fraction: string;
}

export interface FormatOptions {
  locale?: string;
  /** Drop the fraction when it is zero (₹25,000 instead of ₹25,000.00). */
  trimZeroFraction?: boolean;
  /** Show "+" for positive values. */
  signDisplay?: "auto" | "always" | "never";
  minus?: string;
}

const formatterCache = new Map<string, Intl.NumberFormat>();

function currencyFormatter(locale: string, currency: string, exponent: number): Intl.NumberFormat {
  const key = `${locale}|${currency}|${exponent}`;
  let formatter = formatterCache.get(key);
  if (!formatter) {
    formatter = new Intl.NumberFormat(locale, {
      style: "currency",
      currency,
      minimumFractionDigits: exponent,
      maximumFractionDigits: exponent,
    });
    formatterCache.set(key, formatter);
  }
  return formatter;
}

/**
 * Split an amount into display parts using locale grouping (en-IN → 1,23,456)
 * without ever converting the amount to a float.
 */
export function moneyParts(minor: number, currency: string = DEFAULT_CURRENCY, options: FormatOptions = {}): MoneyParts {
  assertMinor(minor);
  const { locale = DEFAULT_LOCALE, trimZeroFraction = false, signDisplay = "auto", minus = MINUS } = options;
  const exponent = minorUnitExponent(currency);
  const negative = minor < 0;
  const abs = BigInt(Math.abs(minor));
  const major = abs / pow10(exponent);
  const frac = abs % pow10(exponent);

  // formatToParts accepts BigInt, so grouping is exact for any safe amount.
  const parts = currencyFormatter(locale, currency, exponent).formatToParts(major);
  let symbol = "";
  let integer = "";
  let decimal = ".";
  let symbolFirst = true;
  let seenNumber = false;
  for (const part of parts) {
    if (part.type === "currency") {
      symbol = part.value;
      symbolFirst = !seenNumber;
    } else if (part.type === "integer" || part.type === "group") {
      integer += part.value;
      seenNumber = true;
    } else if (part.type === "decimal") {
      decimal = part.value;
    }
  }

  let fraction = exponent === 0 ? "" : frac.toString().padStart(exponent, "0");
  if (trimZeroFraction && frac === BigInt(0)) fraction = "";

  let sign = "";
  if (negative && signDisplay !== "never") sign = minus;
  else if (!negative && minor !== 0 && signDisplay === "always") sign = "+";

  return { negative, sign, symbol, symbolFirst, integer, decimal: fraction ? decimal : "", fraction };
}

/** "₹1,23,456.78", "−₹500.00", "+₹2,000" */
export function formatMoney(minor: number, currency: string = DEFAULT_CURRENCY, options: FormatOptions = {}): string {
  const p = moneyParts(minor, currency, options);
  const number = `${p.integer}${p.decimal}${p.fraction}`;
  return p.symbolFirst ? `${p.sign}${p.symbol}${number}` : `${p.sign}${number} ${p.symbol}`;
}

/** Words for screen readers: "minus 500 Indian rupees". Keeps the exact digits. */
export function moneyAriaLabel(minor: number, currency: string = DEFAULT_CURRENCY, locale = DEFAULT_LOCALE): string {
  const p = moneyParts(minor, currency, { locale, trimZeroFraction: true });
  const exponent = minorUnitExponent(currency);
  const major = BigInt(Math.abs(minor)) / pow10(exponent);
  // currencyDisplay "name" picks the plural form for the whole-unit count.
  const unit =
    new Intl.NumberFormat(locale, { style: "currency", currency, currencyDisplay: "name", maximumFractionDigits: 0 })
      .formatToParts(p.fraction ? BigInt(2) : major)
      .find((part) => part.type === "currency")?.value ?? currency;
  return `${p.negative ? "minus " : ""}${p.integer}${p.fraction ? `.${p.fraction}` : ""} ${unit}`;
}
