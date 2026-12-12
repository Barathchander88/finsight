import type { Metadata } from "next";
import { Suspense } from "react";
import { ModuleSkeleton } from "@/components/dashboard/module-skeleton";
import { HealthView } from "@/components/intelligence/health-view";
import { ModuleFrame } from "@/components/shared/module-frame";
import { previewWorkspace } from "@/lib/workspace/load";

export const metadata: Metadata = { title: "Money health" };

export default function HealthPage() {
  return (
    <Suspense fallback={<ModuleSkeleton />}>
      <HealthBody />
    </Suspense>
  );
}

async function HealthBody() {
  const workspace = await previewWorkspace();
  return (
    <ModuleFrame workspace={workspace}>
      <HealthView workspace={workspace} />
    </ModuleFrame>
  );
}
