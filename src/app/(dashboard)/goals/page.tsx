import type { Metadata } from "next";
import { Suspense } from "react";
import { GoalsView } from "@/components/goals/goals-view";
import { ModuleSkeleton } from "@/components/dashboard/module-skeleton";
import { ModuleFrame } from "@/components/shared/module-frame";
import { liveWorkspace } from "@/lib/workspace/load";

export const metadata: Metadata = { title: "Savings goals" };

export default function GoalsPage() {
  return (
    <Suspense fallback={<ModuleSkeleton />}>
      <Goals />
    </Suspense>
  );
}

async function Goals() {
  const workspace = await liveWorkspace();
  return (
    <ModuleFrame workspace={workspace}>
      <GoalsView workspace={workspace} />
    </ModuleFrame>
  );
}
