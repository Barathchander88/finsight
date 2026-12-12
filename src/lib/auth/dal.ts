import "server-only";

import { redirect } from "next/navigation";
import { io } from "next/cache";
import { cache } from "react";
import { SIGN_IN_ROUTE } from "@/constants/routes";
import { profileFromRow, type Profile } from "@/lib/data/rows";
import { createClient } from "@/lib/supabase/server";

/**
 * Data access layer for identity. Every server read of "who is this?" goes
 * through here, and every answer comes from a verified JWT (getClaims), never
 * from an unverified cookie.
 */
export interface SessionUser {
  id: string;
  email: string | null;
}

export const getSessionUser = cache(async (): Promise<SessionUser | null> => {
  // Verifying the JWT reads the clock (expiry check). Mark this request-time
  // first, so Next never tries to prerender it ("Date.now() while prerendering").
  await io();
  const supabase = await createClient();
  const { data, error } = await supabase.auth.getClaims();
  if (error || !data?.claims?.sub) return null;
  const email = typeof data.claims.email === "string" ? data.claims.email : null;
  return { id: data.claims.sub, email };
});

export async function requireUser(): Promise<SessionUser> {
  const user = await getSessionUser();
  if (!user) redirect(SIGN_IN_ROUTE);
  return user;
}

export const getProfile = cache(async (): Promise<Profile | null> => {
  const user = await getSessionUser();
  if (!user) return null;
  const supabase = await createClient();
  const { data, error } = await supabase.from("profiles").select("*").eq("user_id", user.id).maybeSingle();
  if (error) throw new Error(`Could not load your profile: ${error.message}`);
  return data ? profileFromRow(data) : null;
});

/** Signed-in user plus their profile; sends unfinished users to onboarding. */
export async function requireOnboardedProfile(): Promise<{ user: SessionUser; profile: Profile }> {
  const user = await requireUser();
  const profile = await getProfile();
  if (!profile) redirect(SIGN_IN_ROUTE);
  if (!profile.onboardingCompletedAt) redirect(`/onboarding?step=${profile.onboardingStep}`);
  return { user, profile };
}
