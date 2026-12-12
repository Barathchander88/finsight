import type { Metadata } from "next";
import { Suspense } from "react";
import { AccountsView } from "@/components/accounts/accounts-view";
import { ModuleSkeleton } from "@/components/dashboard/module-skeleton";
import { ModuleFrame } from "@/components/shared/module-frame";
import { previewWorkspace } from "@/lib/workspace/load";

export const metadata: Metadata = { title: "Accounts" };

export default function AccountsPage() {
  return (
    <Suspense fallback={<ModuleSkeleton />}>
      <Accounts />
    </Suspense>
  );
}

async function Accounts() {
  const workspace = await previewWorkspace();
  return (
    <ModuleFrame workspace={workspace}>
      <AccountsView workspace={workspace} />
    </ModuleFrame>
  );
}
