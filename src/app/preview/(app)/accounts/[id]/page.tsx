import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { Suspense } from "react";
import { AccountDetailView } from "@/components/accounts/account-detail-view";
import { ModuleSkeleton } from "@/components/dashboard/module-skeleton";
import { ModuleFrame } from "@/components/shared/module-frame";
import { accountDetail } from "@/lib/views/accounts";
import { previewWorkspace } from "@/lib/workspace/load";

export const metadata: Metadata = { title: "Account" };

export default function AccountPage({ params }: PageProps<"/preview/accounts/[id]">) {
  return (
    <Suspense fallback={<ModuleSkeleton />}>
      <Account params={params} />
    </Suspense>
  );
}

async function Account({ params }: { params: PageProps<"/preview/accounts/[id]">["params"] }) {
  const [{ id }, workspace] = await Promise.all([params, previewWorkspace()]);
  const detail = accountDetail(workspace, id);
  if (!detail) notFound();
  return (
    <ModuleFrame workspace={workspace}>
      <AccountDetailView workspace={workspace} detail={detail} />
    </ModuleFrame>
  );
}
