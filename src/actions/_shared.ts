import "server-only";

/**
 * Helpers shared by every server action. Each action:
 *   1. refuses to run without Supabase configured (the preview),
 *   2. reads the caller from a verified JWT (getClaims),
 *   3. re-validates its input with the same Zod schema the form used,
 *   4. writes through the caller's own session, so Row Level Security and the
 *      composite foreign keys enforce ownership in the database as well,
 *   5. maps database errors to plain sentences (never raw messages).
 */
import { revalidatePath } from "next/cache";
import { getSessionUser, type SessionUser } from "@/lib/auth/dal";
import { appUnlocked } from "@/lib/pin/server";
import { isSupabaseConfigured } from "@/lib/supabase/env";
import { createClient } from "@/lib/supabase/server";
import type { ActionResult } from "@/lib/validation/common";

export const PREVIEW_ERROR: { ok: false; error: string } = {
  ok: false,
  error: "This is a preview without a database. Connect Supabase to save records.",
};

export const SESSION_ENDED: { ok: false; error: string } = { ok: false, error: "Your session has ended. Sign in again." };

export const APP_LOCKED: { ok: false; error: string } = {
  ok: false,
  error: "FinSight is locked on this phone. Enter your PIN, then try again.",
};

type Supabase = Awaited<ReturnType<typeof createClient>>;

/**
 * Runs `fn` with the signed-in user and their Supabase client, or returns a safe
 * error. Refuses while this device's app lock (PIN) is closed, except for the
 * unlock flow itself (`allowLocked`).
 */
export async function withUser<T>(
  fn: (ctx: { user: SessionUser; supabase: Supabase }) => Promise<ActionResult<T>>,
  options: { allowLocked?: boolean } = {},
): Promise<ActionResult<T>> {
  if (!isSupabaseConfigured()) return PREVIEW_ERROR;
  const user = await getSessionUser();
  if (!user) return SESSION_ENDED;
  const supabase = await createClient();
  if (!options.allowLocked && !(await appUnlocked(user.id, supabase))) return APP_LOCKED;
  return fn({ user, supabase });
}

export interface DbError {
  code?: string;
  message?: string;
}

/**
 * A plain-language message for a database error. Messages raised on purpose
 * by our own SQL functions (errcode 23514/P0002/42501 with a sentence) are
 * safe to show; anything else becomes a generic sentence.
 */
export function dbMessage(error: DbError, fallback: string): string {
  const own =
    error.message &&
    /^[A-Z][^\n]{3,140}$/.test(error.message) &&
    !/violates|syntax|relation|column|permission denied|duplicate key/i.test(error.message);
  switch (error.code) {
    case "23503":
      return "Something this refers to no longer exists. Refresh and try again.";
    case "23505":
      return /reimport|import_batches/.test(error.message ?? "") ? "This file has already been imported." : "That already exists.";
    case "23514":
    case "P0002":
    case "42501":
      return own ? error.message! : "Some values aren't allowed. Check the form and try again.";
    case "22P02":
      return "That item doesn't exist.";
    default:
      return fallback;
  }
}

/** Every page whose figures can change after a ledger write. */
const LEDGER_PATHS = [
  "/overview",
  "/transactions",
  "/income",
  "/expenses",
  "/budgets",
  "/accounts",
  "/recurring",
  "/goals",
  "/investments",
  "/debts",
  "/reports",
  "/forecast",
] as const;

export function revalidateLedger(): void {
  for (const p of LEDGER_PATHS) revalidatePath(p, p === "/accounts" ? "layout" : "page");
}

export function ok<T>(message: string, data?: T): ActionResult<T> {
  return data === undefined ? { ok: true, message } : { ok: true, message, data };
}
