"use server";

/**
 * In-app notifications. FinSight derives them from the user's own records
 * (bills due, budget alerts, late pay, goal milestones…); `dedupe_key` makes
 * each one appear once however often this runs. Nothing is sent outside the
 * app: no email or SMS. Phones that turned on push get the same alerts from
 * the scheduled notifier (/api/cron/notify) while the app is closed.
 */
import { revalidatePath } from "next/cache";
import { getProfile } from "@/lib/auth/dal";
import type { SupabaseClient } from "@supabase/supabase-js";
import { insertDueNotifications } from "@/lib/notifications/sync";
import { type ActionResult, uuidString } from "@/lib/validation/common";
import { loadWorkspace } from "@/services/workspace";
import { ok, withUser } from "./_shared";

/** Adds any notifications that are due and not yet in the inbox. */
export async function syncNotificationsAction(): Promise<ActionResult<{ added: number }>> {
  return withUser(async ({ user, supabase }) => {
    const profile = await getProfile();
    if (!profile?.onboardingCompletedAt) return ok("Nothing to check yet", { added: 0 });
    const workspace = await loadWorkspace(user.id, profile);
    const result = await insertDueNotifications(supabase as unknown as SupabaseClient, user.id, workspace);
    if (!result.ok) return { ok: false, error: result.error };
    const added = result.added.length;
    if (added > 0) revalidatePath("/", "layout");
    return ok(added > 0 ? `${added} new` : "Up to date", { added });
  });
}

export async function markNotificationReadAction(id: unknown): Promise<ActionResult> {
  return withUser(async ({ supabase }) => {
    const parsed = uuidString.safeParse(id);
    if (!parsed.success) return { ok: false, error: "That notification doesn't exist." };
    const { error } = await supabase
      .from("notifications")
      .update({ read_at: new Date().toISOString() })
      .eq("id", parsed.data)
      .is("read_at", null);
    if (error) return { ok: false, error: "Couldn't update the notification." };
    revalidatePath("/", "layout");
    return ok("Marked read");
  });
}
