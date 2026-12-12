import { describe, expect, it } from "vitest";
import {
  formatMoney,
  minorUnitExponent,
  moneyAriaLabel,
  moneyParts,
  multiplyMinor,
  parseMoney,
  sumMinor,
  toDecimalString,
} from "@/lib/finance/money";

describe("minorUnitExponent", () => {
  it("knows each currency's minor unit", () => {
    expect(minorUnitExponent("INR")).toBe(2);
    expect(minorUnitExponent("usd")).toBe(2);
    expect(minorUnitExponent("JPY")).toBe(0);
    expect(minorUnitExponent("KWD")).toBe(3);
  });

  it("rejects unknown codes", () => {
    expect(() => minorUnitExponent("NOPE")).toThrow(/Unknown currency/);
  });
});

describe("parseMoney", () => {
  it.each([
    ["25000", 2_500_000],
    ["25,000", 2_500_000],
    ["1,23,456.78", 12_345_678],
    ["₹ 6,700", 670_000],
    ["Rs. 99.5", 9_950],
    ["0.01", 1],
    ["0", 0],
    ["  42.  ", 4_200],
  ])("parses %s → %i paise", (input, minor) => {
    expect(parseMoney(input)).toEqual({ ok: true, minor });
  });

  it("never rounds: more decimals than the currency allows is an error", () => {
    const result = parseMoney("10.005");
    expect(result.ok).toBe(false);
    expect(!result.ok && result.error).toMatch(/at most 2 decimal places/);
  });

  it("avoids float drift that `x * 100` would introduce", () => {
    // 1.1 * 100 === 110.00000000000001 and 4.35 * 100 === 434.99999999999994 in JS.
    expect(parseMoney("1.10")).toEqual({ ok: true, minor: 110 });
    expect(parseMoney("4.35")).toEqual({ ok: true, minor: 435 });
    expect(parseMoney("0.29")).toEqual({ ok: true, minor: 29 });
  });

  it("handles currencies without minor units", () => {
    expect(parseMoney("5000", "JPY")).toEqual({ ok: true, minor: 5000 });
    expect(parseMoney("50.5", "JPY").ok).toBe(false);
  });

  it("rejects negatives unless allowed", () => {
    expect(parseMoney("-500").ok).toBe(false);
    expect(parseMoney("−500", "INR", { allowNegative: true })).toEqual({ ok: true, minor: -50_000 });
  });

  it("rejects zero when asked", () => {
    expect(parseMoney("0", "INR", { allowZero: false }).ok).toBe(false);
  });

  it.each(["", "abc", "12a", "1.2.3", "--5", "1e5"])("rejects %j", (input) => {
    expect(parseMoney(input).ok).toBe(false);
  });

  it("rejects amounts beyond the safe integer range", () => {
    expect(parseMoney("999999999999999999").ok).toBe(false);
  });
});

describe("formatMoney", () => {
  it("uses Indian digit grouping", () => {
    expect(formatMoney(12_345_678)).toBe("₹1,23,456.78");
    expect(formatMoney(1_000_000_000)).toBe("₹1,00,00,000.00");
  });

  it("marks negatives with a true minus sign", () => {
    expect(formatMoney(-50_000)).toBe("−₹500.00");
    expect(formatMoney(-1)).toBe("−₹0.01");
  });

  it("can trim a zero fraction and show explicit plus", () => {
    expect(formatMoney(2_500_000, "INR", { trimZeroFraction: true })).toBe("₹25,000");
    expect(formatMoney(250_050, "INR", { trimZeroFraction: true })).toBe("₹2,500.50");
    expect(formatMoney(100, "INR", { signDisplay: "always" })).toBe("+₹1.00");
    expect(formatMoney(0, "INR", { signDisplay: "always" })).toBe("₹0.00");
  });

  it("stays exact for the largest safe amount", () => {
    expect(formatMoney(Number.MAX_SAFE_INTEGER, "INR", { locale: "en-US" })).toBe("₹90,071,992,547,409.91");
  });

  it("formats other currencies", () => {
    expect(formatMoney(5000, "JPY", { locale: "en-US" })).toBe("¥5,000");
    expect(formatMoney(123_456, "USD", { locale: "en-US" })).toBe("$1,234.56");
  });

  it("refuses non-integer input", () => {
    expect(() => formatMoney(1.5)).toThrow();
  });
});

describe("moneyParts", () => {
  it("splits an amount for styled display", () => {
    expect(moneyParts(-12_345_678)).toEqual({
      negative: true,
      sign: "−",
      symbol: "₹",
      symbolFirst: true,
      integer: "1,23,456",
      decimal: ".",
      fraction: "78",
    });
  });
});

describe("toDecimalString", () => {
  it("round-trips through parseMoney", () => {
    for (const minor of [0, 1, 99, 100, 12_345_678, -50_005]) {
      const text = toDecimalString(minor);
      expect(parseMoney(text, "INR", { allowNegative: true })).toEqual({ ok: true, minor });
    }
  });
});

describe("integer arithmetic", () => {
  it("sums and multiplies exactly", () => {
    expect(sumMinor([10, 20, 30])).toBe(60);
    expect(sumMinor([])).toBe(0);
    expect(multiplyMinor(2_800_000, 3)).toBe(8_400_000);
  });

  it("guards overflow and floats", () => {
    expect(() => sumMinor([Number.MAX_SAFE_INTEGER, 1])).toThrow();
    expect(() => sumMinor([0.1, 0.2])).toThrow();
    expect(() => multiplyMinor(100, 1.5)).toThrow();
  });
});

describe("moneyAriaLabel", () => {
  it("reads amounts in words for screen readers", () => {
    expect(moneyAriaLabel(-50_000)).toBe("minus 500 Indian rupees");
    expect(moneyAriaLabel(12_345_678)).toBe("1,23,456.78 Indian rupees");
    expect(moneyAriaLabel(100)).toBe("1 Indian rupee");
  });
});
