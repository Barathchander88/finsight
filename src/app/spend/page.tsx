import type { Metadata } from "next";
import { Suspense } from "react";
import { ModuleFrame } from "@/components/shared/module-frame";
import { SpendShell, SpendSkeleton } from "@/components/spend/spend-shell";
import { SpendScreen } from "@/components/spend/spend-view";
import { spendSetup } from "@/lib/spend/setup";
import { liveWorkspace } from "@/lib/workspace/load";

export const metadata: Metadata = { title: "Add a spend" };

/** The installed app opens here: one screen to record a spend. */
export default function SpendPage() {
  return (
    <SpendShell>
      <Suspense fallback={<SpendSkeleton />}>
        <Spend />
      </Suspense>
    </SpendShell>
  );
}

async function Spend() {
  const workspace = await liveWorkspace();
  return (
    <ModuleFrame workspace={workspace}>
      <SpendScreen setup={spendSetup(workspace)} base="" />
    </ModuleFrame>
  );
}
