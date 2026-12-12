/**
 * The Investments module's figures. Values are the ones the user entered,
 * with their dates; FinSight never fetches prices. Returns are simple
 * (gain ÷ invested), not annualised and not XIRR.
 */
import { type Portfolio, portfolio } from "@/lib/calculations/investments";
import type { Holding } from "@/lib/data/rows";
import type { Workspace } from "@/lib/workspace/types";
import { ASSET_TYPE_LABELS } from "@/lib/validation/investments";

export interface InvestmentsView {
  portfolio: Portfolio;
  holdings: Map<string, Holding>;
  slices: Array<{ id: string; label: string; minor: number; shareBp: number; count: number }>;
}

export function investmentsView(w: Workspace): InvestmentsView {
  const p = portfolio(w.holdings, w.settings.today);
  return {
    portfolio: p,
    holdings: new Map(w.holdings.map((h) => [h.id, h])),
    slices: p.allocation.map((a) => ({
      id: a.assetType,
      label: ASSET_TYPE_LABELS[a.assetType as keyof typeof ASSET_TYPE_LABELS] ?? a.assetType,
      minor: a.valueMinor,
      shareBp: a.share.available ? a.share.basisPoints : 0,
      count: a.count,
    })),
  };
}
