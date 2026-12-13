import "server-only";

import type { SupabaseClient } from "@supabase/supabase-js";
import type { Workspace } from "@/lib/workspace/types";
import { releaseNotification } from "@/lib/releases";
import { workspaceNotifications } from "./from-workspace";

export interface InsertedNotification {
  id: string;
  kind: string;
  title: string;
  body: string | null;
  link: string | null;
}

const COLUMNS = "id, kind, title, body, link";

/**
 * Adds the notifications that are due for this workspace and not yet in the
 * inbox (`dedupe_key` makes each appear once, however often this runs), and
 * returns exactly the rows that were added. Used by the in-app check and by
 * the scheduled notifier, which pushes the returned rows to the user's phones.
 * Includes the current release's "What's new" notice (src/lib/releases.ts),
 * once per user.
 */
export async function insertDueNotifications(
  supabase: SupabaseClient,
  userId: string,
  workspace: Workspace,
): Promise<{ ok: true; added: InsertedNotification[] } | { ok: false; error: string }> {
  const candidates = [...workspaceNotifications(workspace), releaseNotification()];

  const keys = candidates.map((c) => c.dedupeKey);
  const { data: existing, error: readError } = await supabase
    .from("notifications")
    .select("dedupe_key")
    .eq("user_id", userId)
    .in("dedupe_key", keys);
  if (readError) return { ok: false, error: "Notifications couldn't be checked." };
  const seen = new Set((existing ?? []).map((r) => r.dedupe_key as string));
  const fresh = candidates.filter((c) => !seen.has(c.dedupeKey));
  if (fresh.length === 0) return { ok: true, added: [] };

  const rows = fresh.map((c) => ({
    user_id: userId,
    kind: c.kind,
    title: c.title.slice(0, 140),
    body: c.body.slice(0, 1000),
    link: c.link,
    dedupe_key: c.dedupeKey,
  }));
  const { data, error } = await supabase.from("notifications").insert(rows).select(COLUMNS);
  if (!error) return { ok: true, added: (data ?? []) as InsertedNotification[] };
  // Another tab or the scheduler may have added some meanwhile: one at a time.
  if (error.code !== "23505") return { ok: false, error: "Notifications couldn't be updated." };
  const added: InsertedNotification[] = [];
  for (const row of rows) {
    const { data: one, error: oneError } = await supabase.from("notifications").insert(row).select(COLUMNS).maybeSingle();
    if (!oneError && one) added.push(one as InsertedNotification);
  }
  return { ok: true, added };
}
