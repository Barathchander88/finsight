import "server-only";

import type { SupabaseClient } from "@supabase/supabase-js";
import webpush from "web-push";
import type { PushPayload } from "./payload";

export function vapidPublicKey(): string | null {
  return process.env.NEXT_PUBLIC_VAPID_PUBLIC_KEY?.trim() || null;
}

/** True when the server can sign pushes (both VAPID keys are set). */
export function pushConfigured(): boolean {
  return Boolean(vapidPublicKey() && process.env.VAPID_PRIVATE_KEY?.trim());
}

let configured = false;
function configure() {
  if (configured) return;
  webpush.setVapidDetails(
    process.env.VAPID_SUBJECT?.trim() || "https://finsightapp.vercel.app",
    vapidPublicKey()!,
    process.env.VAPID_PRIVATE_KEY!.trim(),
  );
  configured = true;
}

interface SubscriptionRow {
  id: string;
  endpoint: string;
  p256dh: string;
  auth: string;
}

/**
 * Sends each payload to every device the user turned push on for. Devices the
 * push service reports as gone (404 or 410: uninstalled, permission revoked)
 * are removed. `supabase` is either the user's own client (test push) or the
 * service-role client (scheduled notifier); both only touch this user's rows.
 */
export async function sendToUser(
  supabase: SupabaseClient,
  userId: string,
  payloads: readonly PushPayload[],
): Promise<{ devices: number; sent: number; removed: number }> {
  if (payloads.length === 0 || !pushConfigured()) return { devices: 0, sent: 0, removed: 0 };
  configure();
  const { data, error } = await supabase.from("push_subscriptions").select("id, endpoint, p256dh, auth").eq("user_id", userId);
  if (error || !data?.length) return { devices: 0, sent: 0, removed: 0 };

  let sent = 0;
  const gone = new Set<string>();
  const delivered = new Set<string>();
  for (const sub of data as SubscriptionRow[]) {
    for (const payload of payloads) {
      if (gone.has(sub.id)) break;
      try {
        await webpush.sendNotification({ endpoint: sub.endpoint, keys: { p256dh: sub.p256dh, auth: sub.auth } }, JSON.stringify(payload), {
          TTL: 12 * 60 * 60,
          urgency: "normal",
          topic: payload.tag.replace(/[^A-Za-z0-9_-]/g, "").slice(0, 32),
        });
        sent += 1;
        delivered.add(sub.id);
      } catch (err) {
        const status = (err as { statusCode?: number }).statusCode;
        if (status === 404 || status === 410) gone.add(sub.id);
      }
    }
  }
  if (gone.size > 0)
    await supabase
      .from("push_subscriptions")
      .delete()
      .in("id", [...gone])
      .eq("user_id", userId);
  if (delivered.size > 0) {
    await supabase
      .from("push_subscriptions")
      .update({ last_sent_at: new Date().toISOString() })
      .in("id", [...delivered])
      .eq("user_id", userId);
  }
  return { devices: data.length, sent, removed: gone.size };
}
