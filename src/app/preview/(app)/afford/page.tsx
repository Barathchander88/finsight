import type { Metadata } from "next";
import { Suspense } from "react";
import { ModuleSkeleton } from "@/components/dashboard/module-skeleton";
import { AffordView } from "@/components/intelligence/afford-view";
import { ModuleFrame } from "@/components/shared/module-frame";
import { affordQueryFromParams } from "@/lib/intelligence/affordability";
import { previewWorkspace } from "@/lib/workspace/load";

export const metadata: Metadata = { title: "Can I afford it?" };

type SearchParams = Promise<Record<string, string | string[] | undefined>>;

export default function AffordPage({ searchParams }: { searchParams: SearchParams }) {
  return (
    <Suspense fallback={<ModuleSkeleton />}>
      <AffordBody searchParams={searchParams} />
    </Suspense>
  );
}

async function AffordBody({ searchParams }: { searchParams: SearchParams }) {
  const [workspace, params] = await Promise.all([previewWorkspace(), searchParams]);
  return (
    <ModuleFrame workspace={workspace}>
      <AffordView workspace={workspace} query={affordQueryFromParams(params, workspace)} />
    </ModuleFrame>
  );
}
