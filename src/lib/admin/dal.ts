import "server-only";

import type { SupabaseClient } from "@supabase/supabase-js";
import { notFound } from "next/navigation";
import { getSessionUser, type SessionUser } from "@/lib/auth/dal";
import { createAdminClient } from "@/lib/supabase/admin";
import { isSupabaseConfigured } from "@/lib/supabase/env";
import { isAdminId } from "./owner";

/**
 * Server-side admin check. Called by every admin page, data loader and action
 * (not only the layout: layouts are not re-run on every navigation). The
 * identity comes from the verified JWT (getClaims), the owner list from the
 * server-only env var. Anyone else gets the ordinary 404.
 */
export async function getAdmin(): Promise<SessionUser | null> {
  if (!isSupabaseConfigured()) return null;
  const user = await getSessionUser();
  return user && isAdminId(user.id) ? user : null;
}

export async function requireAdmin(): Promise<SessionUser> {
  const admin = await getAdmin();
  if (!admin) notFound();
  return admin;
}

/**
 * The server-key client for admin reads and writes. Only reachable after
 * requireAdmin(); it is the one path that can read across users, and the
 * database functions it calls return counts and dates only.
 */
export async function requireAdminDb(): Promise<{ admin: SessionUser; db: SupabaseClient }> {
  const admin = await requireAdmin();
  const db = createAdminClient() as SupabaseClient | null;
  if (!db) throw new Error("The server key (SUPABASE_SECRET_KEY) isn't set, so the admin panel can't read data.");
  return { admin, db };
}

/** Appends one row to admin_audit_logs. Never pass money values in details. */
export async function recordAdminAction(
  db: SupabaseClient,
  actorId: string,
  action: string,
  target?: { type: string; id: string } | null,
  details: Record<string, string | number | boolean | null> = {},
): Promise<void> {
  const { error } = await db.from("admin_audit_logs").insert({
    actor_id: actorId,
    action,
    target_type: target?.type ?? null,
    target_id: target?.id ?? null,
    details,
  });
  if (error) throw new Error("The admin action couldn't be recorded, so it was not completed.");
}

/** Why an admin action didn't happen. Codes only: never error text or values. */
export type AdminFailureReason = "not_found" | "already_sent" | "refused" | "db_error" | "error";

/**
 * Follows an action's audit row when the change itself then failed, so the
 * log never shows an attempt as done. Best effort: the action has already
 * failed, and a second failure to write must not hide the first.
 */
export async function recordAdminFailure(
  db: SupabaseClient,
  actorId: string,
  action: string,
  target: { type: string; id: string } | null,
  reason: AdminFailureReason,
): Promise<void> {
  try {
    const { error } = await db.from("admin_audit_logs").insert({
      actor_id: actorId,
      action: `${action}.failed`,
      target_type: target?.type ?? null,
      target_id: target?.id ?? null,
      details: { reason },
    });
    if (error) console.error(JSON.stringify({ event: "admin_audit_failure_not_recorded", action, code: error.code }));
  } catch {
    console.error(JSON.stringify({ event: "admin_audit_failure_not_recorded", action }));
  }
}
