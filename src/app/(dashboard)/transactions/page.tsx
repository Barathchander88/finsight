import type { Metadata } from "next";
import { Suspense } from "react";
import { ModuleSkeleton } from "@/components/dashboard/module-skeleton";
import { ModuleFrame } from "@/components/shared/module-frame";
import { TransactionsView } from "@/components/transactions/transactions-view";
import { liveWorkspace } from "@/lib/workspace/load";

export const metadata: Metadata = { title: "Transactions" };

export default function TransactionsPage({ searchParams }: PageProps<"/transactions">) {
  return (
    <Suspense fallback={<ModuleSkeleton rows={10} />}>
      <Transactions searchParams={searchParams} />
    </Suspense>
  );
}

async function Transactions({ searchParams }: { searchParams: PageProps<"/transactions">["searchParams"] }) {
  const [workspace, params] = await Promise.all([liveWorkspace(), searchParams]);
  return (
    <ModuleFrame workspace={workspace}>
      <TransactionsView workspace={workspace} params={params} />
    </ModuleFrame>
  );
}
