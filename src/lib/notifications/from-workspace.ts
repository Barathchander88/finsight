import type { AppNotification } from "@/lib/data/rows";
import type { Workspace } from "@/lib/workspace/types";
import { generateNotifications, type NotificationCandidate } from "./generate";

/** Notification candidates for a workspace (pure). */
export function workspaceNotifications(w: Workspace): NotificationCandidate[] {
  return generateNotifications({
    today: w.settings.today,
    currency: w.settings.currency,
    prefs: w.notificationPrefs,
    rules: w.rules,
    budgets: w.budgets,
    categories: w.categories,
    entries: w.transactions,
    incomeSources: w.incomeSources,
    incomeRecords: w.incomeRecords,
    goals: w.goals,
  });
}

/** For the preview, which has no database: candidates shown as unread notifications. */
export function previewNotifications(w: Workspace, createdAt: string): AppNotification[] {
  return workspaceNotifications(w).map((n) => ({
    id: `n-${n.dedupeKey}`,
    kind: n.kind,
    title: n.title,
    body: n.body,
    link: `/preview${n.link}`,
    read: false,
    createdAt,
  }));
}
