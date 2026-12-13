"use server";

/**
 * Push notifications for this device: turn on (store the browser's push
 * subscription), turn off, send a test, and the in-app reminder for people
 * who chose "Maybe later". The scheduled notifier (/api/cron/notify) sends the
 * real alerts.
 */
import type { SupabaseClient } from "@supabase/supabase-js";
import { revalidatePath } from "next/cache";
import { testPayload } from "@/lib/push/payload";
import { PUSH_SETTINGS_LINK } from "@/lib/push/prompt";
import { pushConfigured, sendToUser } from "@/lib/push/send";
import { createAdminClient } from "@/lib/supabase/admin";
import type { ActionResult } from "@/lib/validation/common";
import { pushEndpointSchema, pushSubscriptionSchema } from "@/lib/validation/push";
import { ok, withUser } from "./_shared";

const NOT_CONFIGURED = { ok: false as const, error: "Push notifications aren't set up on this server yet." };

export async function savePushSubscriptionAction(subscription: unknown, userAgent: unknown): Promise<ActionResult> {
  return withUser(async ({ user, supabase }) => {
    if (!pushConfigured()) return NOT_CONFIGURED;
    const parsed = pushSubscriptionSchema.safeParse(subscription);
    if (!parsed.success) return { ok: false, error: "This browser gave an unusable push address. Try again." };
    const { endpoint, keys } = parsed.data;

    // The same browser may have been registered by someone who signed in here
    // before. Holding the subscription proves it is this browser, so the old
    // row is replaced (the service-role client can see other users' rows).
    const admin = createAdminClient() as SupabaseClient | null;
    await (admin ?? (supabase as unknown as SupabaseClient)).from("push_subscriptions").delete().eq("endpoint", endpoint);

    const { error } = await supabase.from("push_subscriptions").insert({
      user_id: user.id,
      endpoint,
      p256dh: keys.p256dh,
      auth: keys.auth,
      user_agent: typeof userAgent === "string" ? userAgent.slice(0, 300) : null,
    });
    if (error) return { ok: false, error: "Notifications couldn't be turned on. Try again." };
    return ok("Notifications are on for this device");
  });
}

export async function removePushSubscriptionAction(endpoint: unknown): Promise<ActionResult> {
  return withUser(async ({ user, supabase }) => {
    const parsed = pushEndpointSchema.safeParse(endpoint);
    if (!parsed.success) return ok("Notifications are off for this device");
    await supabase.from("push_subscriptions").delete().eq("endpoint", parsed.data).eq("user_id", user.id);
    return ok("Notifications are off for this device");
  });
}

export async function sendTestPushAction(): Promise<ActionResult<{ sent: number }>> {
  return withUser(async ({ user, supabase }) => {
    if (!pushConfigured()) return NOT_CONFIGURED;
    const result = await sendToUser(supabase as unknown as SupabaseClient, user.id, [testPayload()]);
    if (result.devices === 0) return { ok: false, error: "No device has notifications turned on yet." };
    if (result.sent === 0) return { ok: false, error: "The test couldn't be delivered. Turn notifications off and on again." };
    return ok(result.sent === 1 ? "Test sent" : `Test sent to ${result.sent} devices`, { sent: result.sent });
  });
}

/**
 * "Maybe later" on the pop-up: if none of this user's devices gets
 * notifications, leave one reminder in the bell. At most one a month
 * (dedupe_key push-reminder:YYYY-MM).
 */
export async function remindPushLaterAction(): Promise<ActionResult<{ added: boolean }>> {
  return withUser(async ({ user, supabase }) => {
    const { count, error: countError } = await supabase
      .from("push_subscriptions")
      .select("id", { count: "exact", head: true })
      .eq("user_id", user.id);
    if (countError) return { ok: false, error: "Couldn't check your devices." };
    if ((count ?? 0) > 0) return ok("Another device already gets notifications", { added: false });

    const { error } = await supabase.from("notifications").insert({
      user_id: user.id,
      kind: "system",
      title: "Turn on notifications to get more from FinSight",
      body: "You're missing bill reminders, budget alerts and pay alerts while the app is closed. Tap here and choose Turn on notifications.",
      link: PUSH_SETTINGS_LINK,
      dedupe_key: `push-reminder:${new Date().toISOString().slice(0, 7)}`,
    });
    if (error && error.code !== "23505") return { ok: false, error: "Couldn't save the reminder." };
    if (!error) revalidatePath("/", "layout");
    return ok("Reminder saved", { added: !error });
  });
}
