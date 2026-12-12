import type { Metadata } from "next";
import { Suspense } from "react";
import { AnalystView } from "@/components/ai-analyst/analyst-view";
import { ModuleSkeleton } from "@/components/dashboard/module-skeleton";
import { ModuleFrame } from "@/components/shared/module-frame";
import { starterQuestions } from "@/lib/assistant/engine";
import { previewWorkspace } from "@/lib/workspace/load";

export const metadata: Metadata = { title: "Ask FinSight (preview)" };

/** The preview answers from the sample records on the server. No AI, nothing stored. */
export default function PreviewAskFinSightPage() {
  return (
    <Suspense fallback={<ModuleSkeleton />}>
      <AiAnalyst />
    </Suspense>
  );
}

async function AiAnalyst() {
  const workspace = await previewWorkspace();
  return (
    <ModuleFrame workspace={workspace}>
      <AnalystView workspace={workspace} status="preview" starters={starterQuestions(workspace)} turns={[]} conversationId={null} />
    </ModuleFrame>
  );
}
