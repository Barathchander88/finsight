import type { Metadata } from "next";
import { Suspense } from "react";
import { OverviewSkeleton } from "@/components/dashboard/overview-skeleton";
import { OverviewView } from "@/components/dashboard/overview-view";
import { ModuleFrame } from "@/components/shared/module-frame";
import { hourIn } from "@/lib/finance/dates";
import { overviewDecisions } from "@/lib/intelligence";
import { periodFromUrl } from "@/lib/overview/from-search-params";
import { emptyWorkspace, overviewData, overviewExtras } from "@/lib/views/overview";
import { previewWorkspace } from "@/lib/workspace/load";

export const metadata: Metadata = { title: "Preview" };

/** /preview shows the sample data; /preview?empty=1 shows a brand-new account. */
export default function PreviewPage({ searchParams }: PageProps<"/preview">) {
  return (
    <Suspense fallback={<OverviewSkeleton />}>
      <PreviewOverview searchParams={searchParams} />
    </Suspense>
  );
}

async function PreviewOverview({ searchParams }: { searchParams: PageProps<"/preview">["searchParams"] }) {
  const [sample, params] = await Promise.all([previewWorkspace(), searchParams]);
  const workspace = params.empty === "1" ? emptyWorkspace(sample) : sample;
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
