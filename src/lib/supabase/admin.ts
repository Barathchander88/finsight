import "server-only";

import { createClient } from "@supabase/supabase-js";
import { requireSupabaseEnv } from "./env";

/**
 * Privileged client. Bypasses RLS, so it is used for exactly one thing:
 * deleting the signed-in user's own auth account. Never import it into code
 * that can reach the browser.
 */
export function createAdminClient() {
  const secret = process.env.SUPABASE_SECRET_KEY?.trim() || process.env.SUPABASE_SERVICE_ROLE_KEY?.trim();
  if (!secret) return null;
  const { url } = requireSupabaseEnv();
  return createClient(url, secret, {
    auth: { autoRefreshToken: false, persistSession: false },
  });
}
