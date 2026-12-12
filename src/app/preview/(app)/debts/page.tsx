import type { Metadata } from "next";
import { Suspense } from "react";
import { DebtsView } from "@/components/debts/debts-view";
import { ModuleSkeleton } from "@/components/dashboard/module-skeleton";
import { ModuleFrame } from "@/components/shared/module-frame";
import { previewWorkspace } from "@/lib/workspace/load";

export const metadata: Metadata = { title: "Debts" };

export default function DebtsPage() {
  return (
    <Suspense fallback={<ModuleSkeleton />}>
      <Debts />
    </Suspense>
  );
}

async function Debts() {
  const workspace = await previewWorkspace();
  return (
    <ModuleFrame workspace={workspace}>
      <DebtsView workspace={workspace} />
    </ModuleFrame>
  );
}
