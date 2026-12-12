import type { Metadata } from "next";
import { Suspense } from "react";
import { ModuleFrame } from "@/components/shared/module-frame";
import { SpendShell, SpendSkeleton } from "@/components/spend/spend-shell";
import { SpendScreen } from "@/components/spend/spend-view";
import { spendSetup } from "@/lib/spend/setup";
import { previewWorkspace } from "@/lib/workspace/load";

export const metadata: Metadata = { title: "Add a spend (preview)" };

/** /preview/spend: the quick spend screen on sample data; nothing is saved. */
export default function PreviewSpendPage() {
  return (
    <SpendShell>
      <Suspense fallback={<SpendSkeleton />}>
        <Spend />
      </Suspense>
    </SpendShell>
  );
}

async function Spend() {
  const workspace = await previewWorkspace();
  return (
    <ModuleFrame workspace={workspace}>
      <SpendScreen setup={spendSetup(workspace)} base="/preview" />
    </ModuleFrame>
  );
}
