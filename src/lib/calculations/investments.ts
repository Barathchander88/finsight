/**
 * Investments (PRD §13, §18).
 *
 * Values are the ones the user entered, with their dates. FinSight never
 * fetches or invents market prices and never recommends what to buy or sell.
 *
 *   gain          = current value − amount invested
 *   simple return = gain ÷ amount invested × 100   (not annualised)
 *
 * Holdings without a current value count at cost in the portfolio value and
 * are left out of the return, so they never show a fake 0% return.
 */
import { type IsoDate, daysBetween } from "@/lib/finance/dates";
import { sumMinor } from "@/lib/finance/money";
import { type Ratio, ratio } from "@/lib/finance/ratio";
import type { HoldingInput } from "./types";

export interface HoldingWithType extends HoldingInput {
  assetType: string;
}

export interface HoldingPerformance {
  id: string;
  name: string;
  assetType: string;
  investedMinor: number;
  valueMinor: number;
  valued: boolean;
  gainMinor: number | null;
  simpleReturn: Ratio | null;
  valuationDate: IsoDate | null;
  /** Days since the valuation date. */
  valuationAgeDays: number | null;
}

export interface Portfolio {
  investedMinor: number;
  /** Current values, with unvalued holdings at cost. */
  valueMinor: number;
  /** Over valued holdings only. */
  valuedInvestedMinor: number;
  valuedValueMinor: number;
  gainMinor: number;
  simpleReturn: Ratio;
  holdings: HoldingPerformance[];
  allocation: Array<{ assetType: string; valueMinor: number; share: Ratio; count: number }>;
  unvaluedCount: number;
  /** Valuations older than 90 days. */
  staleCount: number;
  oldestValuation: IsoDate | null;
}

export const STALE_VALUATION_DAYS = 90;

export function portfolio(holdings: readonly HoldingWithType[], today: IsoDate): Portfolio {
  const rows: HoldingPerformance[] = holdings.map((h) => {
    const valued = h.currentValueMinor !== null;
    const value = h.currentValueMinor ?? h.investedMinor;
    const gain = valued ? value - h.investedMinor : null;
    return {
      id: h.id,
      name: h.name,
      assetType: h.assetType,
      investedMinor: h.investedMinor,
      valueMinor: value,
      valued,
      gainMinor: gain,
      simpleReturn: gain === null ? null : ratio(gain, h.investedMinor),
      valuationDate: h.valuationDate,
      valuationAgeDays: h.valuationDate ? daysBetween(h.valuationDate, today) : null,
    };
  });

  const valuedRows = rows.filter((r) => r.valued);
  const valuedInvestedMinor = sumMinor(valuedRows.map((r) => r.investedMinor));
  const valuedValueMinor = sumMinor(valuedRows.map((r) => r.valueMinor));
  const gainMinor = valuedValueMinor - valuedInvestedMinor;
  const valueMinor = sumMinor(rows.map((r) => r.valueMinor));

  const byType = new Map<string, { values: number[]; count: number }>();
  for (const r of rows) {
    const bucket = byType.get(r.assetType) ?? { values: [], count: 0 };
    bucket.values.push(r.valueMinor);
    bucket.count += 1;
    byType.set(r.assetType, bucket);
  }
  const allocation = [...byType.entries()]
    .map(([assetType, b]) => {
      const v = sumMinor(b.values);
      return { assetType, valueMinor: v, share: ratio(v, valueMinor), count: b.count };
    })
    .sort((a, b) => b.valueMinor - a.valueMinor);

  const dates = rows
    .map((r) => r.valuationDate)
    .filter((d): d is IsoDate => d !== null)
    .sort();
  return {
    investedMinor: sumMinor(rows.map((r) => r.investedMinor)),
    valueMinor,
    valuedInvestedMinor,
    valuedValueMinor,
    gainMinor,
    simpleReturn: ratio(gainMinor, valuedInvestedMinor),
    holdings: rows.sort((a, b) => b.valueMinor - a.valueMinor),
    allocation,
    unvaluedCount: rows.length - valuedRows.length,
    staleCount: rows.filter((r) => r.valuationAgeDays !== null && r.valuationAgeDays > STALE_VALUATION_DAYS).length,
    oldestValuation: dates[0] ?? null,
  };
}
