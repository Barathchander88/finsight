import type { Metadata } from "next";
import { Suspense } from "react";
import { PageHeader } from "@/components/dashboard/panel";
import { SettingsView } from "@/components/settings/settings-view";
import { isAiConfigured } from "@/lib/ai/provider";
import { requireOnboardedProfile } from "@/lib/auth/dal";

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
  return <SettingsView profile={profile} email={profile.email ?? user.email} aiConfigured={isAiConfigured()} />;
}
