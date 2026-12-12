/** How long analyst conversations are kept (profiles.ai_retention). Pure. */
import type { WorkspaceAiSettings } from "@/lib/workspace/types";

export type Retention = WorkspaceAiSettings["retention"];

export const RETENTION_LABELS: Record<Retention, string> = {
  none: "Not kept",
  "30_days": "Kept for 30 days",
  "90_days": "Kept for 90 days",
  until_deleted: "Kept until you delete them",
};

/**
 * Messages created before the returned instant should be deleted.
 * "all" = keep nothing; null = keep everything.
 */
export function retentionCutoff(retention: Retention, now: Date = new Date()): string | "all" | null {
  switch (retention) {
    case "none":
      return "all";
    case "30_days":
      return new Date(now.getTime() - 30 * 86_400_000).toISOString();
    case "90_days":
      return new Date(now.getTime() - 90 * 86_400_000).toISOString();
    case "until_deleted":
      return null;
  }
}

export function keepsHistory(retention: Retention): boolean {
  return retention !== "none";
}
