import type { Metadata } from "next";
import { Suspense } from "react";
import { ModuleSkeleton } from "@/components/dashboard/module-skeleton";
import { ModuleFrame } from "@/components/shared/module-frame";
import { IncomeView } from "@/components/income/income-view";
import { previewWorkspace } from "@/lib/workspace/load";

export const metadata: Metadata = { title: "Income" };

export default function IncomePage() {
  return (
    <Suspense fallback={<ModuleSkeleton />}>
      <Income />
    </Suspense>
  );
}

async function Income() {
  const workspace = await previewWorkspace();
  return (
    <ModuleFrame workspace={workspace}>
      <IncomeView workspace={workspace} />
    </ModuleFrame>
  );
}
