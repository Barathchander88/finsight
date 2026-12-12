import type { Metadata } from "next";
import { Suspense } from "react";
import { ModuleSkeleton } from "@/components/dashboard/module-skeleton";
import { ModuleFrame } from "@/components/shared/module-frame";
import { RecurringView } from "@/components/recurring/recurring-view";
import { previewWorkspace } from "@/lib/workspace/load";

export const metadata: Metadata = { title: "Bills & recurring" };

export default function RecurringPage() {
  return (
    <Suspense fallback={<ModuleSkeleton />}>
      <Recurring />
    </Suspense>
  );
}

async function Recurring() {
  const workspace = await previewWorkspace();
  return (
    <ModuleFrame workspace={workspace}>
      <RecurringView workspace={workspace} />
    </ModuleFrame>
  );
}
