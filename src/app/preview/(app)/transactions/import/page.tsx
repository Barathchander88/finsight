import type { Metadata } from "next";
import { Suspense } from "react";
import { ModuleSkeleton } from "@/components/dashboard/module-skeleton";
import { ModuleFrame } from "@/components/shared/module-frame";
import { ImportView } from "@/components/transactions/import-view";
import { previewWorkspace } from "@/lib/workspace/load";

export const metadata: Metadata = { title: "Import transactions" };

export default function ImportPage() {
  return (
    <Suspense fallback={<ModuleSkeleton />}>
      <Import />
    </Suspense>
  );
}

async function Import() {
  const workspace = await previewWorkspace();
  return (
    <ModuleFrame workspace={workspace}>
      <ImportView workspace={workspace} />
    </ModuleFrame>
  );
}
