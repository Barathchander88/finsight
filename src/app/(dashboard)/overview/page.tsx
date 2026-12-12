import type { Metadata } from "next";
import { Suspense } from "react";
import { OverviewSkeleton } from "@/components/dashboard/overview-skeleton";
import { OverviewView } from "@/components/dashboard/overview-view";
import { ModuleFrame } from "@/components/shared/module-frame";
import { hourIn } from "@/lib/finance/dates";
import { overviewDecisions } from "@/lib/intelligence";
import { periodFromUrl } from "@/lib/overview/from-search-params";
import { overviewData, overviewExtras } from "@/lib/views/overview";
import { liveWorkspace } from "@/lib/workspace/load";

export const metadata: Metadata = { title: "Overview" };

export default function OverviewPage({ searchParams }: PageProps<"/overview">) {
  return (
    <Suspense fallback={<OverviewSkeleton />}>
      <Overview searchParams={searchParams} />
    </Suspense>
  );
}

async function Overview({ searchParams }: { searchParams: PageProps<"/overview">["searchParams"] }) {
  const [workspace, params] = await Promise.all([liveWorkspace(), searchParams]);
  const { settings } = workspace;
  const period = periodFromUrl(params, settings.today, settings);
  return (
    <ModuleFrame workspace={workspace}>
      <OverviewView
        data={overviewData(workspace, period)}
        workspace={workspace}
        extras={overviewExtras(workspace, period)}
        decisions={overviewDecisions(workspace)}
        name={workspace.user.name}
        locale={settings.locale}
        hour={hourIn(settings.timezone)}
        welcome={params.welcome === "1"}
      />
    </ModuleFrame>
  );
}
