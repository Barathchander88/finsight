import type { Metadata } from "next";
import { Suspense } from "react";
import { ModuleSkeleton } from "@/components/dashboard/module-skeleton";
import { ModuleFrame } from "@/components/shared/module-frame";
import { BudgetsView } from "@/components/budgets/budgets-view";
import { liveWorkspace } from "@/lib/workspace/load";

export const metadata: Metadata = { title: "Budgets" };

export default function BudgetsPage() {
  return (
    <Suspense fallback={<ModuleSkeleton />}>
      <Budgets />
    </Suspense>
  );
}

async function Budgets() {
  const workspace = await liveWorkspace();
  return (
    <ModuleFrame workspace={workspace}>
      <BudgetsView workspace={workspace} />
    </ModuleFrame>
  );
}
