import type { Metadata } from "next";
import { Suspense } from "react";
import { InvestmentsView } from "@/components/investments/investments-view";
import { ModuleSkeleton } from "@/components/dashboard/module-skeleton";
import { ModuleFrame } from "@/components/shared/module-frame";
import { previewWorkspace } from "@/lib/workspace/load";

export const metadata: Metadata = { title: "Investments" };

export default function InvestmentsPage() {
  return (
    <Suspense fallback={<ModuleSkeleton />}>
      <Investments />
    </Suspense>
  );
}

async function Investments() {
  const workspace = await previewWorkspace();
  return (
    <ModuleFrame workspace={workspace}>
      <InvestmentsView workspace={workspace} />
    </ModuleFrame>
  );
}
