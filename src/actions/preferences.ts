"use server";

/** Notification preferences. The AI preferences live in src/actions/profile.ts. */
import { revalidatePath } from "next/cache";
import { type ActionResult, fieldErrors } from "@/lib/validation/common";
import { notificationPrefsSchema } from "@/lib/validation/preferences";
import { withUser } from "./_shared";

export async function updateNotificationPrefsAction(input: unknown): Promise<ActionResult> {
  return withUser(async ({ user, supabase }) => {
    const parsed = notificationPrefsSchema.safeParse(input);
    if (!parsed.success) return { ok: false, error: "Check the switches and try again", fieldErrors: fieldErrors(parsed.error) };

    const { data: current, error: readError } = await supabase
      .from("profiles")
      .select("notification_prefs")
      .eq("user_id", user.id)
      .maybeSingle();
    if (readError || !current) return { ok: false, error: "Your preferences couldn't be loaded. Try again." };
    // Keep any other keys stored alongside the switches.
    const merged = { ...((current.notification_prefs as Record<string, unknown> | null) ?? {}), ...parsed.data };

    const { error } = await supabase.from("profiles").update({ notification_prefs: merged }).eq("user_id", user.id);
    if (error) return { ok: false, error: "Your notification settings couldn't be saved. Try again." };
    revalidatePath("/", "layout");
    return { ok: true, message: "Notification settings saved" };
  });
}
