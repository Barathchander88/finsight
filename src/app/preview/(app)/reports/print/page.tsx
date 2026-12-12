import type { Metadata } from "next";
import { Suspense } from "react";
import { ModuleSkeleton } from "@/components/dashboard/module-skeleton";
import { ReportPrintView } from "@/components/reports/report-print-view";
import { ModuleFrame } from "@/components/shared/module-frame";
import { previewWorkspace } from "@/lib/workspace/load";

export const metadata: Metadata = { title: "Print report", robots: { index: false } };

export default function ReportPrintPage({ searchParams }: PageProps<"/preview/reports/print">) {
  return (
    <Suspense fallback={<ModuleSkeleton />}>
      <ReportPrint searchParams={searchParams} />
    </Suspense>
  );
}

async function ReportPrint({ searchParams }: { searchParams: PageProps<"/preview/reports/print">["searchParams"] }) {
  const [workspace, params] = await Promise.all([previewWorkspace(), searchParams]);
  return (
    <ModuleFrame workspace={workspace}>
      <ReportPrintView workspace={workspace} params={params} generatedAt={new Date().toISOString()} />
    </ModuleFrame>
  );
}
