"use server";

import { redirect } from "next/navigation";
import { HOME_ROUTE, SIGN_IN_ROUTE, safeNextPath } from "@/constants/routes";
import { getProductSettings } from "@/lib/settings/product";
import { isSupabaseConfigured, siteUrl } from "@/lib/supabase/env";
import { createClient } from "@/lib/supabase/server";
import { forgotPasswordSchema, newPasswordSchema, signInSchema, signUpSchema } from "@/lib/validation/auth";
import { type ActionResult, fieldErrors } from "@/lib/validation/common";

const NOT_CONFIGURED: ActionResult = {
  ok: false,
  error: "Sign-in isn't available yet: this FinSight instance has no Supabase project connected.",
};

function authMessage(code: string | undefined, fallback: string): string {
  switch (code) {
    case "invalid_credentials":
      return "That email and password don't match. Check both and try again.";
    case "email_not_confirmed":
      return "Confirm your email first. Use the link we sent when you signed up.";
    case "user_already_exists":
    case "email_exists":
      return "An account with this email already exists. Sign in instead.";
    case "weak_password":
      return "Choose a stronger password: 10+ characters with upper and lower case letters and a number.";
    case "over_request_rate_limit":
    case "over_email_send_rate_limit":
      return "Too many attempts. Wait a minute, then try again.";
    case "same_password":
      return "Choose a password you haven't used for this account before.";
    case "reauthentication_needed":
      return "For your security, sign in again before changing your password.";
    default:
      return fallback;
  }
}

export async function signInAction(input: unknown, next?: string): Promise<ActionResult> {
  if (!isSupabaseConfigured()) return NOT_CONFIGURED;
  const parsed = signInSchema.safeParse(input);
  if (!parsed.success) return { ok: false, error: "Check the highlighted fields", fieldErrors: fieldErrors(parsed.error) };

  const supabase = await createClient();
  const { error } = await supabase.auth.signInWithPassword(parsed.data);
  if (error) return { ok: false, error: authMessage(error.code, "We couldn't sign you in. Try again.") };

  redirect(safeNextPath(next, HOME_ROUTE));
}

export async function signUpAction(input: unknown): Promise<ActionResult> {
  if (!isSupabaseConfigured()) return NOT_CONFIGURED;
  const parsed = signUpSchema.safeParse(input);
  if (!parsed.success) return { ok: false, error: "Check the highlighted fields", fieldErrors: fieldErrors(parsed.error) };
  // Owner switch (/admin/settings). Defaults to open if it can't be read.
  if (!(await getProductSettings()).signupsOpen) {
    return { ok: false, error: "FinSight isn't taking new accounts right now. If you already have one, sign in." };
  }

  const supabase = await createClient();
  const { data, error } = await supabase.auth.signUp({
    email: parsed.data.email,
    password: parsed.data.password,
    options: {
      data: { full_name: parsed.data.fullName },
      emailRedirectTo: `${siteUrl()}/auth/confirm?next=/onboarding`,
    },
  });
  if (error) return { ok: false, error: authMessage(error.code, "We couldn't create your account. Try again.") };

  // With email confirmation off, Supabase signs the user straight in.
  if (data.session) redirect("/onboarding");
  redirect(`/check-email?email=${encodeURIComponent(parsed.data.email)}`);
}

export async function requestPasswordResetAction(input: unknown): Promise<ActionResult> {
  if (!isSupabaseConfigured()) return NOT_CONFIGURED;
  const parsed = forgotPasswordSchema.safeParse(input);
  if (!parsed.success) return { ok: false, error: "Enter a valid email address", fieldErrors: fieldErrors(parsed.error) };

  const supabase = await createClient();
  const { error } = await supabase.auth.resetPasswordForEmail(parsed.data.email, {
    redirectTo: `${siteUrl()}/auth/confirm?next=/reset-password`,
  });
  if (error && (error.code === "over_email_send_rate_limit" || error.code === "over_request_rate_limit")) {
    return { ok: false, error: authMessage(error.code, "") };
  }
  // Same answer whether or not the address has an account, so emails can't be probed.
  return { ok: true, message: "If an account uses that email, a reset link is on its way. It expires in one hour." };
}

export async function updatePasswordAction(input: unknown): Promise<ActionResult> {
  if (!isSupabaseConfigured()) return NOT_CONFIGURED;
  const parsed = newPasswordSchema.safeParse(input);
  if (!parsed.success) return { ok: false, error: "Check the highlighted fields", fieldErrors: fieldErrors(parsed.error) };

  const supabase = await createClient();
  const { data: claims } = await supabase.auth.getClaims();
  if (!claims?.claims) return { ok: false, error: "Your reset link has expired. Request a new one." };

  const { error } = await supabase.auth.updateUser({ password: parsed.data.password });
  if (error) return { ok: false, error: authMessage(error.code, "We couldn't update your password. Try again.") };
  return { ok: true, message: "Password updated" };
}

export async function resendConfirmationAction(email: string): Promise<ActionResult> {
  if (!isSupabaseConfigured()) return NOT_CONFIGURED;
  const parsed = forgotPasswordSchema.safeParse({ email });
  if (!parsed.success) return { ok: false, error: "Enter a valid email address" };
  const supabase = await createClient();
  const { error } = await supabase.auth.resend({
    type: "signup",
    email: parsed.data.email,
    options: { emailRedirectTo: `${siteUrl()}/auth/confirm?next=/onboarding` },
  });
  if (error) return { ok: false, error: authMessage(error.code, "We couldn't resend the email. Try again shortly.") };
  return { ok: true, message: "Sent. Check your inbox (and spam folder)." };
}

export async function signOutAction(): Promise<void> {
  if (isSupabaseConfigured()) {
    const supabase = await createClient();
    await supabase.auth.signOut({ scope: "local" });
  }
  redirect(SIGN_IN_ROUTE);
}
