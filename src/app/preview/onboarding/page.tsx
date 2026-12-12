import type { Metadata } from "next";
import { io } from "next/cache";
import { Suspense } from "react";
import { OnboardingView } from "@/components/onboarding/onboarding-view";
import type { Account, Goal, IncomeSource, RecurringRule } from "@/lib/data/rows";
import { demoDataset } from "@/lib/dev/demo-data";
import { DEFAULT_TIMEZONE, todayIn } from "@/lib/finance/dates";
import { resolvePeriod } from "@/lib/finance/periods";
import { resolveOnboardingStep } from "@/lib/onboarding/step";
import { buildOverview } from "@/lib/overview/build-overview";

export const metadata: Metadata = { title: "Set up (preview)" };

/** /preview/onboarding?step=1..7 — the wizard with sample records; nothing is saved. */
export default function PreviewOnboardingPage({ searchParams }: PageProps<"/preview/onboarding">) {
  return (
    <Suspense fallback={<div className="min-h-dvh" aria-busy="true" />}>
      <PreviewOnboarding searchParams={searchParams} />
    </Suspense>
  );
}

async function PreviewOnboarding({ searchParams }: { searchParams: PageProps<"/preview/onboarding">["searchParams"] }) {
  const params = await searchParams;
  await io();
  const today = todayIn(DEFAULT_TIMEZONE);
  const demo = demoDataset(today);
  const step = resolveOnboardingStep(params.step ?? "1", 7);
  // The preview fills each list only once the wizard has reached it.
  const accounts = (step > 3 ? demo.accounts : []).map((a) => ({ ...a, institution: null }) as unknown as Account);
  const incomeSources = (step > 4 ? demo.incomeSources : []) as unknown as IncomeSource[];
  const rules = (step > 5 ? demo.rules : []) as unknown as RecurringRule[];
  const goals = (step > 6 ? demo.goals : []) as unknown as Goal[];

  return (
    <OnboardingView
      data={{
        step,
        preview: true,
        prefs: {
          currency: "INR",
          locale: "en-IN",
          dateFormat: "D MMM YYYY",
          timezone: DEFAULT_TIMEZONE,
          today,
          fiscalYearStartMonth: 4,
          defaultPeriod: "this-month",
          preview: true,
        },
        profile: {
          fullName: demo.user.name,
          currency: "INR",
          timezone: DEFAULT_TIMEZONE,
          defaultPeriod: "this-month",
          fiscalYearStartMonth: 4,
        },
        accounts,
        incomeSources,
        rules,
        goals,
        overview:
          step === 7
            ? buildOverview({
                today,
                currency: "INR",
                period: resolvePeriod("this-month", today),
                accounts: demo.accounts,
                entries: demo.entries,
                holdings: demo.holdings,
                liabilities: demo.liabilities,
                incomeSources: demo.incomeSources,
                rules: demo.rules,
                goals: demo.goals,
              })
            : null,
      }}
    />
  );
}
