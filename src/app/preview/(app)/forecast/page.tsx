import type { Metadata } from "next";
import { Suspense } from "react";
import { ModuleSkeleton } from "@/components/dashboard/module-skeleton";
import { ForecastView } from "@/components/forecast/forecast-view";
import { ModuleFrame } from "@/components/shared/module-frame";
import { horizonFromParams } from "@/lib/views/forecast";
import { previewWorkspace } from "@/lib/workspace/load";

export const metadata: Metadata = { title: "Forecast" };

export default function ForecastPage({ searchParams }: PageProps<"/preview/forecast">) {
  return (
    <Suspense fallback={<ModuleSkeleton />}>
      <Forecast searchParams={searchParams} />
    </Suspense>
  );
}

async function Forecast({ searchParams }: { searchParams: PageProps<"/preview/forecast">["searchParams"] }) {
  const [workspace, params] = await Promise.all([previewWorkspace(), searchParams]);
  return (
    <ModuleFrame workspace={workspace}>
      <ForecastView workspace={workspace} horizon={horizonFromParams(params)} />
    </ModuleFrame>
  );
}
