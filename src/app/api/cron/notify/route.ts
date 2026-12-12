import { timingSafeEqual } from "node:crypto";
import type { SupabaseClient } from "@supabase/supabase-js";
import { NextResponse } from "next/server";
import { profileFromRow } from "@/lib/data/rows";
import { insertDueNotifications } from "@/lib/notifications/sync";
import { payloadsFor } from "@/lib/push/payload";
import { sendToUser } from "@/lib/push/send";
import { createAdminClient } from "@/lib/supabase/admin";
import { loadWorkspace } from "@/services/workspace";

/**
 * Scheduled notifier (vercel.json → 09:00 and 19:00 IST). For every onboarded
 * user it adds the alerts that are now due (bills, budgets, late pay, goals)
 * to their inbox and pushes the new ones to the phones that turned push on,
 * so reminders arrive while the app is closed.
 *
 * Only Vercel's scheduler may call it: it sends `Authorization: Bearer
 * <CRON_SECRET>`. The response holds counts only, never personal data.
 */
export const maxDuration = 300;

const PAGE = 200;

function authorised(request: Request): boolean {
  const secret = process.env.CRON_SECRET?.trim();
  if (!secret) return false;
  const given = Buffer.from(request.headers.get("authorization") ?? "");
  const expected = Buffer.from(`Bearer ${secret}`);
  return given.length === expected.length && timingSafeEqual(given, expected);
}

export async function GET(request: Request) {
  if (!authorised(request)) {
    return NextResponse.json({ error: { code: "unauthorised", message: "Not allowed" } }, { status: 401 });
  }
  const admin = createAdminClient() as SupabaseClient | null;
  if (!admin) return NextResponse.json({ error: { code: "not_configured", message: "Server key missing" } }, { status: 503 });

  const totals = { users: 0, alerts: 0, pushes: 0, devicesRemoved: 0, failures: 0 };
  for (let from = 0; ; from += PAGE) {
    const { data: profiles, error } = await admin
      .from("profiles")
      .select("*")
      .not("onboarding_completed_at", "is", null)
      .order("user_id")
      .range(from, from + PAGE - 1);
    if (error) return NextResponse.json({ error: { code: "read_failed", message: "Profiles couldn't be read" }, totals }, { status: 500 });

    for (const row of profiles ?? []) {
      totals.users += 1;
      try {
        const profile = profileFromRow(row);
        const userId = (row as { user_id: string }).user_id;
        const workspace = await loadWorkspace(userId, profile, admin);
        const result = await insertDueNotifications(admin, userId, workspace);
        if (!result.ok) {
          totals.failures += 1;
          continue;
        }
        totals.alerts += result.added.length;
        const push = await sendToUser(admin, userId, payloadsFor(result.added));
        totals.pushes += push.sent;
        totals.devicesRemoved += push.removed;
      } catch {
        // One user's bad data must not stop everyone else's reminders.
        totals.failures += 1;
      }
    }
    if (!profiles || profiles.length < PAGE) break;
  }
  return NextResponse.json({ ok: true, totals });
}
