import "server-only";

import type { SupabaseClient } from "@supabase/supabase-js";
import { cacheLife, cacheTag } from "next/cache";
import { createAdminClient } from "@/lib/supabase/admin";
import { DEFAULT_PRODUCT_SETTINGS, parseProductSettings, type ProductSettings } from "./product-settings";

export const PRODUCT_SETTINGS_TAG = "product-settings";

/** Reads the switches straight from the table (admin pages, after a change). */
export async function readProductSettings(db?: SupabaseClient | null): Promise<ProductSettings> {
  const client = db ?? (createAdminClient() as SupabaseClient | null);
  if (!client) return DEFAULT_PRODUCT_SETTINGS;
  const { data, error } = await client.from("product_settings").select("key, value");
  if (error) return DEFAULT_PRODUCT_SETTINGS;
  return parseProductSettings(data as Array<{ key: string; value: unknown }>);
}

/**
 * The switches for ordinary requests (banner, sign-up, AI, push). Cached for
 * about a minute and expired at once when the owner saves a change, so a
 * switch takes effect within a minute everywhere. Falls back to the defaults
 * (FinSight's behaviour before the switches existed) if the table can't be read.
 * Callers in page components should `await connection()` first so the value
 * is never baked into a build.
 */
export async function getProductSettings(): Promise<ProductSettings> {
  "use cache";
  cacheTag(PRODUCT_SETTINGS_TAG);
  cacheLife({ stale: 60, revalidate: 60, expire: 300 });
  try {
    return await readProductSettings();
  } catch {
    return DEFAULT_PRODUCT_SETTINGS;
  }
}
