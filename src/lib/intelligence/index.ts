/**
 * Decision tools ported from LifeOps: safe to spend, money health, "Can I
 * afford it?" and the monthly review. Computed from the user's records by
 * fixed rules; never AI.
 */
import type { Workspace } from "@/lib/workspace/types";
import { type MoneyHealth, moneyHealth } from "./health-score";
import { type SafeToSpend, safeToSpend } from "./safe-to-spend";

export { COMPUTED_LABEL } from "./shared";

export interface OverviewDecisions {
  safe: SafeToSpend;
  health: MoneyHealth;
}

/** The two cards at the top of the Overview. */
export function overviewDecisions(w: Workspace): OverviewDecisions {
  return { safe: safeToSpend(w), health: moneyHealth(w) };
}
