import type { Metadata } from "next";
import { Suspense } from "react";
import { ModuleSkeleton } from "@/components/dashboard/module-skeleton";
import { ModuleFrame } from "@/components/shared/module-frame";
import { TransactionsView } from "@/components/transactions/transactions-view";
import { previewWorkspace } from "@/lib/workspace/load";

export const metadata: Metadata = { title: "Transactions" };

export default function TransactionsPage({ searchParams }: PageProps<"/preview/transactions">) {
  return (
    <Suspense fallback={<ModuleSkeleton rows={10} />}>
      <Transactions searchParams={searchParams} />
    </Suspense>
  );
}

async function Transactions({ searchParams }: { searchParams: PageProps<"/preview/transactions">["searchParams"] }) {
  const [workspace, params] = await Promise.all([previewWorkspace(), searchParams]);
  return (
    <ModuleFrame workspace={workspace}>
      <TransactionsView workspace={workspace} params={params} />
    </ModuleFrame>
  );
}
