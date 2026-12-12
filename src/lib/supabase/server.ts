import "server-only";

import { createServerClient } from "@supabase/ssr";
import { cookies } from "next/headers";
import { requireSupabaseEnv } from "./env";

/**
 * Server client for Server Components, Server Actions and Route Handlers.
 * Create one per request; it carries the caller's session cookie so every
 * query runs under their Row Level Security policies.
 */
export async function createClient() {
  // Read cookies first: it marks the render as per-request, so nothing that
  // depends on a session is ever prerendered at build time.
  const cookieStore = await cookies();
  const { url, publishableKey } = requireSupabaseEnv();

  return createServerClient(url, publishableKey, {
    cookies: {
      getAll() {
        return cookieStore.getAll();
      },
      setAll(cookiesToSet) {
        try {
          for (const { name, value, options } of cookiesToSet) cookieStore.set(name, value, options);
        } catch {
          // Server Components cannot write cookies. The proxy refreshes sessions,
          // so this is safe to ignore here.
        }
      },
    },
  });
}
