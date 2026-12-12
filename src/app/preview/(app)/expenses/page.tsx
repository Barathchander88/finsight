import type { Metadata } from "next";
import { Suspense } from "react";
import { ModuleSkeleton } from "@/components/dashboard/module-skeleton";
import { ExpensesView } from "@/components/expenses/expenses-view";
import { ModuleFrame } from "@/components/shared/module-frame";
import { periodFromUrl } from "@/lib/overview/from-search-params";
import { previewWorkspace } from "@/lib/workspace/load";

export const metadata: Metadata = { title: "Expenses" };

export default function ExpensesPage({ searchParams }: PageProps<"/preview/expenses">) {
  return (
    <Suspense fallback={<ModuleSkeleton />}>
      <Expenses searchParams={searchParams} />
    </Suspense>
  );
}

async function Expenses({ searchParams }: { searchParams: PageProps<"/preview/expenses">["searchParams"] }) {
  const [workspace, params] = await Promise.all([previewWorkspace(), searchParams]);
  const period = periodFromUrl(params, workspace.settings.today, workspace.settings);
  return (
    <ModuleFrame workspace={workspace}>
      <ExpensesView workspace={workspace} period={period} />
    </ModuleFrame>
  );
}
