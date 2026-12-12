import { describe, expect, it } from "vitest";
import { ceilDivMinor, formatBasisPoints, formatRatio, percentChange, ratio } from "@/lib/finance/ratio";

describe("ratio", () => {
  it("returns basis points with round-half-even", () => {
    expect(ratio(1, 3)).toEqual({ available: true, basisPoints: 3333 });
    expect(ratio(2, 3)).toEqual({ available: true, basisPoints: 6667 });
    expect(ratio(1, 8)).toEqual({ available: true, basisPoints: 1250 });
    // 0.000125 → 1.25 bp → ties go to even (1)
    expect(ratio(1, 8000)).toEqual({ available: true, basisPoints: 1 });
    // 0.000375 → 3.75 bp → 4
    expect(ratio(3, 8000)).toEqual({ available: true, basisPoints: 4 });
  });

  it("never returns NaN or Infinity for a zero denominator", () => {
    expect(ratio(500, 0)).toEqual({ available: false, reason: "zero-denominator" });
    expect(ratio(0, 0)).toEqual({ available: false, reason: "zero-denominator" });
  });

  it("handles negative numerators (negative savings rate)", () => {
    expect(ratio(-1_000, 4_000)).toEqual({ available: true, basisPoints: -2500 });
  });

  it("treats a negative denominator as unavailable", () => {
    expect(ratio(100, -100).available).toBe(false);
  });
});

describe("percentChange", () => {
  it("matches the PRD's food example: ₹3,600 → ₹4,800 is +33.3%", () => {
    const change = percentChange(480_000, 360_000);
    expect(change).toEqual({ available: true, basisPoints: 3333 });
    expect(formatRatio(change, 1, "always")).toBe("+33.3%");
  });

  it("reports decreases as negative", () => {
    expect(formatRatio(percentChange(300, 400))).toBe("−25.0%");
  });

  it("is unavailable when the previous value is zero", () => {
    expect(percentChange(100, 0).available).toBe(false);
    expect(formatRatio(percentChange(100, 0))).toBeNull();
  });
});

describe("formatBasisPoints", () => {
  it.each([
    [3333, 1, "33.3%"],
    [3335, 1, "33.4%"],
    [3345, 1, "33.4%"],
    [5, 1, "0.0%"],
    [15, 1, "0.2%"],
    [10_000, 0, "100%"],
    [-2500, 0, "−25%"],
    [1234, 2, "12.34%"],
  ])("%i bp with %i decimals → %s", (bp, digits, expected) => {
    expect(formatBasisPoints(bp, digits)).toBe(expected);
  });
});

describe("ceilDivMinor", () => {
  it("rounds up so the plan always reaches the target", () => {
    expect(ceilDivMinor(10_000, 3)).toBe(3_334);
    expect(ceilDivMinor(9_000, 3)).toBe(3_000);
    expect(ceilDivMinor(1, 12)).toBe(1);
    expect(ceilDivMinor(0, 4)).toBe(0);
  });

  it("rejects bad partitions", () => {
    expect(() => ceilDivMinor(100, 0)).toThrow();
  });
});
