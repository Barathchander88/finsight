import type { Metadata } from "next";
import { Suspense } from "react";
import { PageHeader } from "@/components/dashboard/panel";
import { FeedbackSection, type OwnFeedback } from "@/components/settings/feedback-section";
import { SettingsView } from "@/components/settings/settings-view";
import { isAiConfigured } from "@/lib/ai/provider";
import { requireOnboardedProfile } from "@/lib/auth/dal";
import { createClient } from "@/lib/supabase/server";

export const metadata: Metadata = { title: "Settings" };

export default function SettingsPage() {
  return (
    <>
      <PageHeader title="Settings" description="Your profile, preferences, privacy and security." />
      <Suspense fallback={<div className="h-96 animate-pulse rounded-2xl bg-muted/70" aria-busy="true" />}>
        <Settings />
      </Suspense>
    </>
  );
}

async function Settings() {
  const { user, profile } = await requireOnboardedProfile();
  const feedback = await loadOwnFeedback();
  return (
    <SettingsView
      profile={profile}
      email={profile.email ?? user.email}
      aiConfigured={isAiConfigured()}
      feedback={<FeedbackSection items={feedback.items} available={feedback.available} />}
    />
  );
}

/** The signed-in user's own feedback (RLS returns only theirs). */
async function loadOwnFeedback(): Promise<{ available: boolean; items: OwnFeedback[] }> {
  const supabase = await createClient();
  const { data, error } = await supabase
    .from("feedback")
    .select("id, kind, message, status, created_at")
    .order("created_at", { ascending: false })
    .limit(10);
  if (error) return { available: !(error.code === "PGRST205" || error.code === "42P01"), items: [] };
  return {
    available: true,
    items: (data ?? []).map((r) => ({ id: r.id, kind: r.kind, message: r.message, status: r.status, createdAt: r.created_at })),
  };
}
