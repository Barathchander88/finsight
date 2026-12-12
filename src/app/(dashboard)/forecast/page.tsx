import type { Metadata } from "next";
import { Suspense } from "react";
import { ModuleSkeleton } from "@/components/dashboard/module-skeleton";
import { ForecastView } from "@/components/forecast/forecast-view";
import { ModuleFrame } from "@/components/shared/module-frame";
import { horizonFromParams } from "@/lib/views/forecast";
import { liveWorkspace } from "@/lib/workspace/load";

export const metadata: Metadata = { title: "Forecast" };

export default function ForecastPage({ searchParams }: PageProps<"/forecast">) {
  return (
    <Suspense fallback={<ModuleSkeleton />}>
      <Forecast searchParams={searchParams} />
    </Suspense>
  );
}

async function Forecast({ searchParams }: { searchParams: PageProps<"/forecast">["searchParams"] }) {
  const [workspace, params] = await Promise.all([liveWorkspace(), searchParams]);
  return (
    <ModuleFrame workspace={workspace}>
      <ForecastView workspace={workspace} horizon={horizonFromParams(params)} />
    </ModuleFrame>
  );
}
