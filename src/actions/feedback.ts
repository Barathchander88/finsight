"use server";

/**
 * Feedback from a signed-in user (Settings → Feedback). Written through the
 * user's own session, so Row Level Security makes it theirs; they can read
 * their own messages and status, nobody else's.
 */
import { revalidatePath } from "next/cache";
import { CURRENT_RELEASE } from "@/lib/releases";
import { feedbackSchema } from "@/lib/validation/admin";
import type { ActionResult } from "@/lib/validation/common";
import { dbMessage, ok, withUser } from "./_shared";

export async function sendFeedbackAction(input: unknown): Promise<ActionResult> {
  return withUser(async ({ supabase }) => {
    const parsed = feedbackSchema.safeParse(input);
    if (!parsed.success) {
      const issue = parsed.error.issues[0];
      return {
        ok: false,
        error: issue?.message ?? "Check the form and try again.",
        fieldErrors: issue ? { [String(issue.path[0])]: issue.message } : undefined,
      };
    }
    const { kind, message, page } = parsed.data;
    const { error } = await supabase.from("feedback").insert({ kind, message, page: page ?? null, app_version: CURRENT_RELEASE.version });
    if (error) {
      if (error.code === "PGRST205" || error.code === "42P01")
        return { ok: false, error: "Feedback isn't available yet. Try again later." };
      return { ok: false, error: dbMessage(error, "Your feedback couldn't be sent. Try again.") };
    }
    revalidatePath("/settings");
    return ok("Thanks. Your feedback was sent.");
  });
}
