/** Notification preferences: one on/off switch per kind, stored in profiles.notification_prefs. */
import { z } from "zod";
import { NOTIFICATION_KINDS, type NotificationKind } from "@/lib/notifications/generate";

export const notificationPrefsSchema = z
  .object(Object.fromEntries(NOTIFICATION_KINDS.map((k) => [k.kind, z.boolean()])) as Record<NotificationKind, z.ZodBoolean>)
  .strict();

export type NotificationPrefsInput = z.input<typeof notificationPrefsSchema>;

/** Current switches from the stored prefs: anything not explicitly false is on. */
export function notificationPrefsFromProfile(stored: Record<string, unknown>): NotificationPrefsInput {
  return Object.fromEntries(NOTIFICATION_KINDS.map((k) => [k.kind, stored[k.kind] !== false])) as NotificationPrefsInput;
}
