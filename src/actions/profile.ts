"use server";

import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { SIGN_IN_ROUTE } from "@/constants/routes";
import { getProfile, getSessionUser } from "@/lib/auth/dal";
import { appUnlocked } from "@/lib/pin/server";
import { createAdminClient } from "@/lib/supabase/admin";
import { isSupabaseConfigured } from "@/lib/supabase/env";
import { createClient } from "@/lib/supabase/server";
import { type ActionResult, fieldErrors } from "@/lib/validation/common";
import { APP_LOCKED } from "./_shared";
import { aiPreferencesSchema, preferencesSchema, profileBasicsSchema, profileNameSchema, themeSchema } from "@/lib/validation/profile";

const PREVIEW: ActionResult = { ok: false, error: "This is a preview without a database. Connect Supabase to save." };

async function updateProfile(values: Record<string, unknown>, success: string): Promise<ActionResult> {
  if (!isSupabaseConfigured()) return PREVIEW;
  const user = await getSessionUser();
  if (!user) return { ok: false, error: "Your session has ended. Sign in again." };
  const supabase = await createClient();
  if (!(await appUnlocked(user.id, supabase))) return APP_LOCKED;
  const { error } = await supabase.from("profiles").update(values).eq("user_id", user.id);
  if (error) return { ok: false, error: "Your changes couldn't be saved. Try again." };
  revalidatePath("/", "layout");
  return { ok: true, message: success };
}

// ---------------------------------------------------------------------------
// Onboarding
// ---------------------------------------------------------------------------
export async function saveProfileBasicsAction(input: unknown): Promise<ActionResult> {
  const parsed = profileBasicsSchema.safeParse(input);
  if (!parsed.success) return { ok: false, error: "Check the highlighted fields", fieldErrors: fieldErrors(parsed.error) };
  const v = parsed.data;
  const result = await updateProfile(
    {
      full_name: v.fullName,
      default_currency: v.currency,
      timezone: v.timezone,
      default_period: v.defaultPeriod,
      fiscal_year_start_month: v.fiscalYearStartMonth,
      number_format: v.currency === "INR" ? "en-IN" : "en-US",
      onboarding_step: 3,
    },
    "Saved",
  );
  if (!result.ok) return result;
  redirect("/onboarding?step=3");
}

/** Move forward to a step (2–7), saving progress so the user can resume later. */
export async function goToOnboardingStepAction(step: number): Promise<void> {
  const target = Math.min(Math.max(Math.trunc(step), 1), 7);
  if (isSupabaseConfigured()) {
    const user = await getSessionUser();
    if (!user) redirect(SIGN_IN_ROUTE);
    const supabase = await createClient();
    // Progress only moves forward, so revisiting an earlier step keeps your place.
    await supabase.from("profiles").update({ onboarding_step: target }).eq("user_id", user.id).lt("onboarding_step", target);
  }
  redirect(`/onboarding?step=${target}`);
}

export async function completeOnboardingAction(): Promise<void> {
  if (!isSupabaseConfigured()) redirect("/preview");
  const user = await getSessionUser();
  if (!user) redirect(SIGN_IN_ROUTE);
  const supabase = await createClient();
  await supabase
    .from("profiles")
    .update({ onboarding_step: 7, onboarding_completed_at: new Date().toISOString() })
    .eq("user_id", user.id)
    .is("onboarding_completed_at", null);
  revalidatePath("/", "layout");
  redirect("/overview?welcome=1");
}

// ---------------------------------------------------------------------------
// Settings
// ---------------------------------------------------------------------------
export async function updateNameAction(input: unknown): Promise<ActionResult> {
  const parsed = profileNameSchema.safeParse(input);
  if (!parsed.success) return { ok: false, error: "Check the highlighted fields", fieldErrors: fieldErrors(parsed.error) };
  return updateProfile({ full_name: parsed.data.fullName }, "Profile saved");
}

export async function updatePreferencesAction(input: unknown): Promise<ActionResult> {
  const parsed = preferencesSchema.safeParse(input);
  if (!parsed.success) return { ok: false, error: "Check the highlighted fields", fieldErrors: fieldErrors(parsed.error) };
  const v = parsed.data;
  return updateProfile(
    {
      default_currency: v.currency,
      timezone: v.timezone,
      date_format: v.dateFormat,
      number_format: v.numberFormat,
      default_period: v.defaultPeriod,
      fiscal_year_start_month: v.fiscalYearStartMonth,
    },
    "Preferences saved",
  );
}

export async function updateThemeAction(theme: unknown): Promise<ActionResult> {
  const parsed = themeSchema.safeParse(theme);
  if (!parsed.success) return { ok: false, error: "Choose light, dark or system" };
  return updateProfile({ theme: parsed.data }, "Appearance saved");
}

export async function updateAiPreferencesAction(input: unknown): Promise<ActionResult> {
  const parsed = aiPreferencesSchema.safeParse(input);
  if (!parsed.success) return { ok: false, error: "Check the highlighted fields", fieldErrors: fieldErrors(parsed.error) };
  const v = parsed.data;
  // Keep the date consent was first given; record a new one only when it is given again.
  const existing = v.consent ? ((await getProfile())?.aiDataConsentAt ?? null) : null;
  return updateProfile(
    {
      ai_enabled: v.enabled,
      ai_provider: v.provider,
      ai_retention: v.retention,
      // Consent is recorded when given and withdrawn when unticked.
      ai_data_consent_at: v.consent ? (existing ?? new Date().toISOString()) : null,
    },
    v.enabled ? "AI analysis is on" : "AI preferences saved",
  );
}

export async function markNotificationsReadAction(): Promise<ActionResult> {
  if (!isSupabaseConfigured()) return PREVIEW;
  const user = await getSessionUser();
  if (!user) return { ok: false, error: "Your session has ended. Sign in again." };
  const supabase = await createClient();
  const { error } = await supabase.from("notifications").update({ read_at: new Date().toISOString() }).is("read_at", null);
  if (error) return { ok: false, error: "Couldn't update notifications" };
  revalidatePath("/", "layout");
  return { ok: true };
}

// ---------------------------------------------------------------------------
// Security
// ---------------------------------------------------------------------------
export async function signOutOtherSessionsAction(): Promise<ActionResult> {
  if (!isSupabaseConfigured()) return PREVIEW;
  const supabase = await createClient();
  const { error } = await supabase.auth.signOut({ scope: "others" });
  if (error) return { ok: false, error: "Couldn't sign out your other sessions. Try again." };
  return { ok: true, message: "Signed out everywhere else" };
}

export async function signOutEverywhereAction(): Promise<void> {
  if (isSupabaseConfigured()) {
    const supabase = await createClient();
    await supabase.auth.signOut({ scope: "global" });
  }
  redirect(SIGN_IN_ROUTE);
}

/**
 * Permanently deletes the signed-in user's auth account. Every financial row
 * references auth.users with ON DELETE CASCADE, so all personal data goes too.
 */
export async function deleteMyAccountAction(confirmation: string): Promise<ActionResult> {
  if (!isSupabaseConfigured()) return PREVIEW;
  if (confirmation.trim() !== "DELETE") return { ok: false, error: "Type DELETE to confirm" };
  const user = await getSessionUser();
  if (!user) return { ok: false, error: "Your session has ended. Sign in again." };
  // Deleting the account is never allowed while this phone's PIN lock is closed.
  if (!(await appUnlocked(user.id, await createClient()))) return APP_LOCKED;

  const admin = createAdminClient();
  if (!admin) {
    return { ok: false, error: "Account deletion isn't configured on this server yet (missing SUPABASE_SECRET_KEY)." };
  }

  const { error } = await admin.auth.admin.deleteUser(user.id);
  if (error) return { ok: false, error: "Your account couldn't be deleted. Try again or contact support." };
  // Deleting the user removes its sessions and refresh tokens; clear this
  // browser's cookies too. Access tokens already issued expire on their own
  // (keep JWT expiry short — see docs/SECURITY.md).
  const supabase = await createClient();
  await supabase.auth.signOut({ scope: "local" });
  redirect("/sign-in?deleted=1");
}

/**
 * "Wipe my data": deletes every financial record (public.reset_my_data, one
 * transaction), restores the default categories and restarts onboarding. The
 * login, preferences, device PINs and push subscriptions stay.
 */
export async function wipeMyDataAction(confirmation: string): Promise<ActionResult> {
  if (!isSupabaseConfigured()) return PREVIEW;
  if (confirmation.trim() !== "RESET") return { ok: false, error: "Type RESET to confirm" };
  const user = await getSessionUser();
  if (!user) return { ok: false, error: "Your session has ended. Sign in again." };
  const supabase = await createClient();
  // Never while this phone's PIN lock is closed.
  if (!(await appUnlocked(user.id, supabase))) return APP_LOCKED;

  const { error } = await supabase.rpc("reset_my_data", { p_confirm: "RESET" });
  if (error) {
    if (error.code === "PGRST202" || error.code === "42883") {
      return { ok: false, error: "Wiping data isn't available on this server yet." };
    }
    return { ok: false, error: "Your data couldn't be wiped. Nothing was deleted. Try again." };
  }
  revalidatePath("/", "layout");
  redirect("/onboarding?step=1");
}
