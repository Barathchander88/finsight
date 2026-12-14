"use server";

/**
 * Owner-only actions for /admin. Each one:
 *   1. re-checks the owner on the server (verified JWT + FINSIGHT_ADMIN_USER_IDS),
 *   2. respects this device's app lock (PIN), like every other action,
 *   3. re-validates its input with the shared Zod schema,
 *   4. records itself in admin_audit_logs before reporting success,
 *   5. never reads or returns anyone's money records.
 */
import type { SupabaseClient } from "@supabase/supabase-js";
import { revalidatePath, updateTag } from "next/cache";
import { getAdmin, recordAdminAction } from "@/lib/admin/dal";
import type { SessionUser } from "@/lib/auth/dal";
import { appUnlocked } from "@/lib/pin/server";
import { pushPathFor } from "@/lib/push/payload";
import { pushConfigured, sendToUser } from "@/lib/push/send";
import { PRODUCT_SETTINGS_TAG, readProductSettings } from "@/lib/settings/product";
import { createAdminClient } from "@/lib/supabase/admin";
import { createClient } from "@/lib/supabase/server";
import {
  broadcastSchema,
  feedbackNoteSchema,
  feedbackStatusSchema,
  settingUpdateSchema,
  userDisableSchema,
  uuidSchema,
} from "@/lib/validation/admin";
import type { ActionResult } from "@/lib/validation/common";
import { APP_LOCKED, dbMessage, ok } from "./_shared";

const NOT_ALLOWED = { ok: false as const, error: "That page isn't available." };
const NO_KEY = { ok: false as const, error: "The server key isn't set, so admin changes can't be saved." };

async function withAdmin<T>(fn: (ctx: { admin: SessionUser; db: SupabaseClient }) => Promise<ActionResult<T>>): Promise<ActionResult<T>> {
  const admin = await getAdmin();
  if (!admin) return NOT_ALLOWED;
  if (!(await appUnlocked(admin.id, await createClient()))) return APP_LOCKED;
  const db = createAdminClient() as SupabaseClient | null;
  if (!db) return NO_KEY;
  try {
    return await fn({ admin, db });
  } catch (error) {
    return { ok: false, error: error instanceof Error && /^[A-Z]/.test(error.message) ? error.message : "That didn't work. Try again." };
  }
}

function invalid(error: { issues: Array<{ message: string }> }): { ok: false; error: string } {
  return { ok: false, error: error.issues[0]?.message ?? "Check the form and try again." };
}

// --- Users ---------------------------------------------------------------------

/** Blocks or restores sign-in. Records stay untouched. */
export async function setUserDisabledAction(input: unknown): Promise<ActionResult> {
  return withAdmin(async ({ admin, db }) => {
    const parsed = userDisableSchema.safeParse(input);
    if (!parsed.success) return invalid(parsed.error);
    const { userId, disabled } = parsed.data;
    if (userId === admin.id) return { ok: false, error: "You can't disable your own account here." };

    // Audit first: if the row can't be written, nothing changes.
    await recordAdminAction(db, admin.id, disabled ? "user.disable" : "user.enable", { type: "user", id: userId });
    // ~100 years; "none" lifts the block.
    const { error } = await db.auth.admin.updateUserById(userId, { ban_duration: disabled ? "876000h" : "none" });
    if (error) return { ok: false, error: "Supabase refused the change. The user may no longer exist." };
    revalidatePath(`/admin/users/${userId}`);
    revalidatePath("/admin/users");
    return ok(disabled ? "Sign-in blocked. Sessions already open end within about an hour." : "Sign-in restored.");
  });
}

// --- Feedback --------------------------------------------------------------------

export async function setFeedbackStatusAction(input: unknown): Promise<ActionResult> {
  return withAdmin(async ({ admin, db }) => {
    const parsed = feedbackStatusSchema.safeParse(input);
    if (!parsed.success) return invalid(parsed.error);
    const { id, status } = parsed.data;
    await recordAdminAction(db, admin.id, "feedback.status", { type: "feedback", id }, { status });
    const done = status === "resolved" || status === "closed";
    const { error } = await db
      .from("feedback")
      .update({ status, resolved_at: done ? new Date().toISOString() : null })
      .eq("id", id);
    if (error) return { ok: false, error: dbMessage(error, "The status couldn't be changed.") };
    revalidatePath("/admin/feedback");
    return ok("Status updated.");
  });
}

export async function addFeedbackNoteAction(input: unknown): Promise<ActionResult> {
  return withAdmin(async ({ admin, db }) => {
    const parsed = feedbackNoteSchema.safeParse(input);
    if (!parsed.success) return invalid(parsed.error);
    const { id, note } = parsed.data;
    await recordAdminAction(db, admin.id, "feedback.note", { type: "feedback", id });
    const { error } = await db.from("feedback_notes").insert({ feedback_id: id, author_id: admin.id, note });
    if (error) return { ok: false, error: dbMessage(error, "The note couldn't be saved.") };
    revalidatePath("/admin/feedback");
    return ok("Note saved.");
  });
}

// --- Announcements ------------------------------------------------------------------

export async function createBroadcastAction(input: unknown): Promise<ActionResult<{ id: string }>> {
  return withAdmin(async ({ admin, db }) => {
    const parsed = broadcastSchema.safeParse(input);
    if (!parsed.success) return invalid(parsed.error);
    const b = parsed.data;
    const { data, error } = await db
      .from("admin_broadcasts")
      .insert({ title: b.title, body: b.body, link: b.link, audience: b.audience, send_push: b.sendPush, created_by: admin.id })
      .select("id")
      .single();
    if (error || !data) return { ok: false, error: dbMessage(error ?? {}, "The draft couldn't be saved.") };
    const id = String((data as { id: string }).id);
    await recordAdminAction(db, admin.id, "broadcast.draft", { type: "broadcast", id }, { audience: b.audience, push: b.sendPush });
    revalidatePath("/admin/notifications");
    return ok("Draft saved. Check it, then send it.", { id });
  });
}

export async function deleteBroadcastDraftAction(id: unknown): Promise<ActionResult> {
  return withAdmin(async ({ admin, db }) => {
    const parsed = uuidSchema.safeParse(id);
    if (!parsed.success) return invalid(parsed.error);
    await recordAdminAction(db, admin.id, "broadcast.delete", { type: "broadcast", id: parsed.data });
    const { error } = await db.from("admin_broadcasts").delete().eq("id", parsed.data).eq("status", "draft");
    if (error) return { ok: false, error: dbMessage(error, "The draft couldn't be deleted.") };
    revalidatePath("/admin/notifications");
    return ok("Draft deleted.");
  });
}

/** Sends a draft to every recipient's inbox, then (if chosen) to their phones. */
export async function sendBroadcastAction(id: unknown): Promise<ActionResult<{ recipients: number; pushed: number }>> {
  return withAdmin(async ({ admin, db }) => {
    const parsed = uuidSchema.safeParse(id);
    if (!parsed.success) return invalid(parsed.error);
    const broadcastId = parsed.data;

    const { data: row, error: readError } = await db
      .from("admin_broadcasts")
      .select("id, title, body, link, send_push, status")
      .eq("id", broadcastId)
      .maybeSingle();
    if (readError || !row) return { ok: false, error: "That announcement no longer exists." };
    const b = row as { id: string; title: string; body: string | null; link: string | null; send_push: boolean; status: string };
    if (b.status !== "draft") return { ok: false, error: "This announcement was already sent." };

    await recordAdminAction(db, admin.id, "broadcast.send", { type: "broadcast", id: broadcastId });
    const { data: recipients, error } = await db.rpc("admin_send_broadcast", { p_id: broadcastId });
    if (error) return { ok: false, error: dbMessage(error, "The announcement couldn't be sent.") };
    const userIds = ((recipients ?? []) as unknown[]).map((r) =>
      typeof r === "string" ? r : String((r as Record<string, unknown>).admin_send_broadcast ?? ""),
    );

    let pushed = 0;
    const settings = await readProductSettings(db);
    if (b.send_push && !settings.pushPaused && pushConfigured() && userIds.length) {
      const payload = {
        title: b.title.slice(0, 120),
        body: (b.body ?? "").slice(0, 240),
        url: pushPathFor(b.link),
        tag: `finsight-broadcast-${b.id}`,
      };
      for (let i = 0; i < userIds.length; i += 200) {
        const chunk = userIds.slice(i, i + 200).filter(Boolean);
        const { data: subs } = await db.from("push_subscriptions").select("user_id").in("user_id", chunk);
        const withPush = [...new Set(((subs ?? []) as Array<{ user_id: string }>).map((s) => s.user_id))];
        for (const userId of withPush) {
          try {
            const result = await sendToUser(db, userId, [payload]);
            pushed += result.sent;
          } catch {
            // One phone's failure must not stop the rest.
          }
        }
      }
      await db.from("admin_broadcasts").update({ pushed }).eq("id", broadcastId);
    }
    revalidatePath("/admin/notifications");
    return ok(
      `Sent to ${userIds.length} ${userIds.length === 1 ? "inbox" : "inboxes"}${pushed ? `, ${pushed} phone notifications` : ""}.`,
      {
        recipients: userIds.length,
        pushed,
      },
    );
  });
}

// --- Product settings -------------------------------------------------------------------

export async function updateProductSettingAction(input: unknown): Promise<ActionResult> {
  return withAdmin(async ({ admin, db }) => {
    const parsed = settingUpdateSchema.safeParse(input);
    if (!parsed.success) return invalid(parsed.error);
    const { key, value } = parsed.data;
    const details: Record<string, string | number | boolean | null> =
      typeof value === "boolean" ? { value } : { enabled: value.enabled, tone: value.tone, length: value.message.length };
    await recordAdminAction(db, admin.id, "settings.update", { type: "setting", id: key }, details);
    const { error } = await db
      .from("product_settings")
      .upsert({ key, value, updated_at: new Date().toISOString(), updated_by: admin.id }, { onConflict: "key" });
    if (error) return { ok: false, error: dbMessage(error, "The setting couldn't be saved.") };
    updateTag(PRODUCT_SETTINGS_TAG);
    revalidatePath("/admin/settings");
    return ok("Saved. It takes effect within a minute.");
  });
}
