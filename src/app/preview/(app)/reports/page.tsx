import type { Metadata } from "next";
import { Suspense } from "react";
import { ModuleSkeleton } from "@/components/dashboard/module-skeleton";
import { ReportsView } from "@/components/reports/reports-view";
import { ModuleFrame } from "@/components/shared/module-frame";
import { previewWorkspace } from "@/lib/workspace/load";

export const metadata: Metadata = { title: "Reports" };

export default function ReportsPage({ searchParams }: PageProps<"/preview/reports">) {
  return (
    <Suspense fallback={<ModuleSkeleton />}>
      <Reports searchParams={searchParams} />
    </Suspense>
  );
}

async function Reports({ searchParams }: { searchParams: PageProps<"/preview/reports">["searchParams"] }) {
  const [workspace, params] = await Promise.all([previewWorkspace(), searchParams]);
  return (
    <ModuleFrame workspace={workspace}>
      <ReportsView workspace={workspace} params={params} generatedAt={new Date().toISOString()} />
    </ModuleFrame>
  );
}
