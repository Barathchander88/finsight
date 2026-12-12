import type { Metadata } from "next";
import { Suspense } from "react";
import { ModuleSkeleton } from "@/components/dashboard/module-skeleton";
import { ReviewView } from "@/components/intelligence/review-view";
import { ModuleFrame } from "@/components/shared/module-frame";
import { reviewMonthFromParams } from "@/lib/intelligence/monthly-review";
import { previewWorkspace } from "@/lib/workspace/load";

export const metadata: Metadata = { title: "Monthly review" };

type SearchParams = Promise<Record<string, string | string[] | undefined>>;

export default function ReviewPage({ searchParams }: { searchParams: SearchParams }) {
  return (
    <Suspense fallback={<ModuleSkeleton />}>
      <ReviewBody searchParams={searchParams} />
    </Suspense>
  );
}

async function ReviewBody({ searchParams }: { searchParams: SearchParams }) {
  const [workspace, params] = await Promise.all([previewWorkspace(), searchParams]);
  return (
    <ModuleFrame workspace={workspace}>
      <ReviewView workspace={workspace} month={reviewMonthFromParams(params, workspace)} />
    </ModuleFrame>
  );
}
