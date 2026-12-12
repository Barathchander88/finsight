import type { Metadata } from "next";
import { io } from "next/cache";
import { redirect } from "next/navigation";
import { Suspense } from "react";
import { signOutAction } from "@/actions/auth";
import { OnboardingView } from "@/components/onboarding/onboarding-view";
import { Button } from "@/components/ui/button";
import { SIGN_IN_ROUTE } from "@/constants/routes";
import { getProfile, requireUser } from "@/lib/auth/dal";
import { todayIn } from "@/lib/finance/dates";
import { resolveOnboardingStep } from "@/lib/onboarding/step";
import { buildOverview } from "@/lib/overview/build-overview";
import { resolvePeriod } from "@/lib/finance/periods";
import { loadUserRecords } from "@/services/records";

export const metadata: Metadata = { title: "Set up" };

export default function OnboardingPage({ searchParams }: PageProps<"/onboarding">) {
  return (
    <Suspense fallback={<div className="min-h-dvh" aria-busy="true" />}>
      <Onboarding searchParams={searchParams} />
    </Suspense>
  );
}

async function Onboarding({ searchParams }: { searchParams: PageProps<"/onboarding">["searchParams"] }) {
  // Everything below is per-request (session, "today"); never prerender any of it.
  await io();
  const user = await requireUser();
  const [profile, params] = await Promise.all([getProfile(), searchParams]);
  if (!profile) redirect(SIGN_IN_ROUTE);
  if (profile.onboardingCompletedAt) redirect("/overview");

  const step = resolveOnboardingStep(params.step, profile.onboardingStep);
  const records = step >= 3 ? await loadUserRecords(user.id) : null;
  const today = todayIn(profile.timezone);
  const overview =
    step === 7 && records
      ? buildOverview({
          today,
          currency: profile.defaultCurrency,
          period: resolvePeriod("this-month", today),
          ...records,
        })
      : null;

  return (
    <OnboardingView
      data={{
        step,
        preview: false,
        prefs: {
          currency: profile.defaultCurrency,
          locale: profile.numberFormat,
          dateFormat: profile.dateFormat,
          timezone: profile.timezone,
          today,
          fiscalYearStartMonth: profile.fiscalYearStartMonth,
          defaultPeriod: profile.defaultPeriod,
          preview: false,
        },
        profile: {
          fullName: profile.fullName ?? "",
          currency: profile.defaultCurrency,
          timezone: profile.timezone,
          defaultPeriod: profile.defaultPeriod,
          fiscalYearStartMonth: profile.fiscalYearStartMonth,
        },
        accounts: records?.accounts ?? [],
        incomeSources: records?.incomeSources ?? [],
        rules: records?.rules ?? [],
        goals: records?.goals ?? [],
        overview,
      }}
      signOut={
        <form action={signOutAction}>
          <Button type="submit" variant="ghost" size="sm">
            Sign out
          </Button>
        </form>
      }
    />
  );
}
