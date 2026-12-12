import type { Metadata } from "next";
import { PageHeader } from "@/components/dashboard/panel";
import { SettingsView } from "@/components/settings/settings-view";
import type { Profile } from "@/lib/data/rows";

export const metadata: Metadata = { title: "Settings (preview)" };

const SAMPLE_PROFILE: Profile = {
  id: "preview",
  userId: "preview",
  fullName: "Demo User",
  email: "demo@finsight.local",
  defaultCurrency: "INR",
  timezone: "Asia/Kolkata",
  fiscalYearStartMonth: 4,
  dateFormat: "D MMM YYYY",
  numberFormat: "en-IN",
  defaultPeriod: "this-month",
  theme: "system",
  aiEnabled: false,
  aiProvider: "anthropic",
  aiDataConsentAt: null,
  aiRetention: "30_days",
  notificationPrefs: {},
  onboardingStep: 7,
  onboardingCompletedAt: "2026-01-01T00:00:00Z",
  createdAt: "2026-01-01T00:00:00Z",
};

export default function PreviewSettingsPage() {
  return (
    <>
      <PageHeader title="Settings" description="Your profile, preferences, privacy and security." />
      <SettingsView profile={SAMPLE_PROFILE} email={SAMPLE_PROFILE.email} />
    </>
  );
}
