import "server-only";

import { getProductSettings } from "@/lib/settings/product";
import { isAiConfigured } from "./provider";

/**
 * True when the AI provider may be called right now: the server is set up for
 * it (isAiConfigured) and the owner hasn't paused it in /admin/settings.
 * The user's own opt-in and consent are checked separately (analystStatus).
 */
export async function aiAvailable(): Promise<boolean> {
  if (!isAiConfigured()) return false;
  return !(await getProductSettings()).aiPaused;
}
