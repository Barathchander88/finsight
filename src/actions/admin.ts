"use server";

/**
 * Owner-only actions for /admin. Each one:
 *   1. re-checks the owner on the server (verified JWT + FINSIGHT_ADMIN_USER_IDS),
 *   2. respects this device's app lock (PIN), like every other action,
 *   3. re-validates its input with the shared Zod schema,
 *   4. records itself in admin_audit_logs before it changes anything, and
 *      records a "<action>.failed" row if the change then doesn't happen,
 *   5. reports success only when a row actually changed,
 *   6. never reads or returns anyone's money records.
 */
import type { SupabaseClient } from "@supabase/supabase-js";
import { revalidatePath, updateTag } from "next/cache";
import { type AdminFailureReason, getAdmin, recordAdminAction, recordAdminFailure } from "@/lib/admin/dal";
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

type Target = { type: string; id: string } | null;
type Details = Record<string, string | number | boolean | null>;

interface AdminCtx {
  admin: SessionUser;
  db: SupabaseClient;
  /** Writes the audit row. Call it before the change; it throws (and so stops the action) if the row can't be written. */
  audit: (action: string, target?: Target, details?: Details) => Promise<void>;
  /** Records that the audited change didn't happen, and returns the error for the screen. */
  failed: (error: string, reason: AdminFailureReason) => Promise<{ ok: false; error: string }>;
  /** The audited change has happened; a later error is not its failure. */
  done: () => void;
}

async function withAdmin<T>(fn: (ctx: AdminCtx) => Promise<ActionResult<T>>): Promise<ActionResult<T>> {
  const admin = await getAdmin();
  if (!admin) return NOT_ALLOWED;
  if (!(await appUnlocked(admin.id, await createClient()))) return APP_LOCKED;
  const db = createAdminClient() as SupabaseClient | null;
  if (!db) return NO_KEY;

  // The last audited action that hasn't finished yet.
  let pending: { action: string; target: Target } | null = null;
  const settle = async (reason: AdminFailureReason) => {
    if (!pending) return;
    const { action, target } = pending;
    pending = null;
    await recordAdminFailure(db, admin.id, action, target, reason);
  };
  const ctx: AdminCtx = {
    admin,
    db,
    audit: async (action, target = null, details = {}) => {
      await recordAdminAction(db, admin.id, action, target, details);
      pending = { action, target };
    },
    failed: async (error, reason) => {
      await settle(reason);
      return { ok: false, error };
    },
    done: () => {
      pending = null;
    },
  };
  try {
    return await fn(ctx);
  } catch (error) {
    await settle("error");
    return { ok: false, error: error instanceof Error && /^[A-Z]/.test(error.message) ? error.message : "That didn't work. Try again." };
  }
}

function invalid(error: { issues: Array<{ message: string }> }): { ok: false; error: string } {
  return { ok: false, error: error.issues[0]?.message ?? "Check the form and try again." };
}

// --- Users ---------------------------------------------------------------------

/** Blocks or restores sign-in. Records stay untouched. */
export async function setUserDisabledAction(input: unknown): Promise<ActionResult> {
  return withAdmin(async ({ admin, db, audit, failed }) => {
    const parsed = userDisableSchema.safeParse(input);
    if (!parsed.success) return invalid(parsed.error);
    const { userId, disabled } = parsed.data;
    if (userId === admin.id) return { ok: false, error: "You can't disable your own account here." };

    // Audit first: if the row can't be written, nothing changes.
    await audit(disabled ? "user.disable" : "user.enable", { type: "user", id: userId });
    // ~100 years; "none" lifts the block.
    const { error } = await db.auth.admin.updateUserById(userId, { ban_duration: disabled ? "876000h" : "none" });
    if (error) return failed("Supabase refused the change. The user may no longer exist.", "refused");
    revalidatePath(`/admin/users/${userId}`);
    revalidatePath("/admin/users");
    return ok(disabled ? "Sign-in blocked. Sessions already open end within about an hour." : "Sign-in restored.");
  });
}

// --- Feedback --------------------------------------------------------------------

export async function setFeedbackStatusAction(input: unknown): Promise<ActionResult> {
  return withAdmin(async ({ db, audit, failed }) => {
    const parsed = feedbackStatusSchema.safeParse(input);
    if (!parsed.success) return invalid(parsed.error);
    const { id, status } = parsed.data;
    await audit("feedback.status", { type: "feedback", id }, { status });
    const done = status === "resolved" || status === "closed";
    const { data, error } = await db
      .from("feedback")
      .update({ status, resolved_at: done ? new Date().toISOString() : null })
      .eq("id", id)
      .select("id");
    if (error) return failed(dbMessage(error, "The status couldn't be changed."), "db_error");
    if (!data?.length) return failed("That feedback no longer exists.", "not_found");
    revalidatePath("/admin/feedback");
    return ok("Status updated.");
  });
}

export async function addFeedbackNoteAction(input: unknown): Promise<ActionResult> {
  return withAdmin(async ({ admin, db, audit, failed }) => {
    const parsed = feedbackNoteSchema.safeParse(input);
    if (!parsed.success) return invalid(parsed.error);
    const { id, note } = parsed.data;
    await audit("feedback.note", { type: "feedback", id });
    const { error } = await db.from("feedback_notes").insert({ feedback_id: id, author_id: admin.id, note });
    // 23503: the feedback it belongs to is gone.
    if (error)
      return failed(
        error.code === "23503" ? "That feedback no longer exists." : dbMessage(error, "The note couldn't be saved."),
        error.code === "23503" ? "not_found" : "db_error",
      );
    revalidatePath("/admin/feedback");
    return ok("Note saved.");
  });
}

// --- Announcements ------------------------------------------------------------------

export async function createBroadcastAction(input: unknown): Promise<ActionResult<{ id: string }>> {
  return withAdmin(async ({ admin, db, audit, failed }) => {
    const parsed = broadcastSchema.safeParse(input);
    if (!parsed.success) return invalid(parsed.error);
    const b = parsed.data;
    // The id is made here so the audit row can name the draft before it exists.
    const id = crypto.randomUUID();
    await audit("broadcast.draft", { type: "broadcast", id }, { audience: b.audience, push: b.sendPush });
    const { error } = await db
      .from("admin_broadcasts")
      .insert({ id, title: b.title, body: b.body, link: b.link, audience: b.audience, send_push: b.sendPush, created_by: admin.id });
    if (error) return failed(dbMessage(error, "The draft couldn't be saved."), "db_error");
    revalidatePath("/admin/notifications");
    return ok("Draft saved. Check it, then send it.", { id });
  });
}

export async function deleteBroadcastDraftAction(id: unknown): Promise<ActionResult> {
  return withAdmin(async ({ db, audit, failed }) => {
    const parsed = uuidSchema.safeParse(id);
    if (!parsed.success) return invalid(parsed.error);
    await audit("broadcast.delete", { type: "broadcast", id: parsed.data });
    const { data, error } = await db.from("admin_broadcasts").delete().eq("id", parsed.data).eq("status", "draft").select("id");
    if (error) return failed(dbMessage(error, "The draft couldn't be deleted."), "db_error");
    if (!data?.length) return failed("That draft was already sent or deleted.", "not_found");
    revalidatePath("/admin/notifications");
    return ok("Draft deleted.");
  });
}

/** Sends a draft to every recipient's inbox, then (if chosen) to their phones. */
export async function sendBroadcastAction(id: unknown): Promise<ActionResult<{ recipients: number; pushed: number }>> {
  return withAdmin(async ({ db, audit, failed, done }) => {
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

    await audit("broadcast.send", { type: "broadcast", id: broadcastId });
    const { data: recipients, error } = await db.rpc("admin_send_broadcast", { p_id: broadcastId });
    // The function re-checks under a row lock: P0002 = gone, 23514 = sent meanwhile (another tab).
    if (error) {
      if (error.code === "P0002") return failed("That announcement no longer exists.", "not_found");
      if (error.code === "23514") return failed("This announcement was already sent.", "already_sent");
      return failed(dbMessage(error, "The announcement couldn't be sent."), "db_error");
    }
    // The inboxes have it now; phone delivery below is best effort.
    done();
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
  return withAdmin(async ({ admin, db, audit, failed }) => {
    const parsed = settingUpdateSchema.safeParse(input);
    if (!parsed.success) return invalid(parsed.error);
    const { key, value } = parsed.data;
    const details: Record<string, string | number | boolean | null> =
      typeof value === "boolean" ? { value } : { enabled: value.enabled, tone: value.tone, length: value.message.length };
    await audit("settings.update", { type: "setting", id: key }, details);
    const { error } = await db
      .from("product_settings")
      .upsert({ key, value, updated_at: new Date().toISOString(), updated_by: admin.id }, { onConflict: "key" });
    if (error) return failed(dbMessage(error, "The setting couldn't be saved."), "db_error");
    updateTag(PRODUCT_SETTINGS_TAG);
    revalidatePath("/admin/settings");
    return ok("Saved. It takes effect within a minute.");
  });
}
