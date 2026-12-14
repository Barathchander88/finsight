import type { Metadata } from "next";
import { Suspense } from "react";
import { AnalystView } from "@/components/ai-analyst/analyst-view";
import { ModuleSkeleton } from "@/components/dashboard/module-skeleton";
import { ModuleFrame } from "@/components/shared/module-frame";
import { loadLatestConversation, purgeExpiredHistory } from "@/lib/ai/history";
import { aiAvailable } from "@/lib/ai/available";
import { keepsHistory } from "@/lib/ai/retention";
import { analystStatus } from "@/lib/ai/status";
import { starterQuestions } from "@/lib/assistant/engine";
import { requireOnboardedProfile } from "@/lib/auth/dal";
import { createClient } from "@/lib/supabase/server";
import { liveWorkspace } from "@/lib/workspace/load";

export const metadata: Metadata = { title: "Ask FinSight" };

export default function AskFinSightPage() {
  return (
    <Suspense fallback={<ModuleSkeleton />}>
      <AiAnalyst />
    </Suspense>
  );
}

async function AiAnalyst() {
  const [workspace, { user }, configured] = await Promise.all([liveWorkspace(), requireOnboardedProfile(), aiAvailable()]);
  const supabase = await createClient();
  // Retention is enforced whenever the analyst is opened.
  await purgeExpiredHistory(supabase, user.id, workspace.ai.retention);
  const history = keepsHistory(workspace.ai.retention) ? await loadLatestConversation(supabase) : { conversationId: null, turns: [] };

  return (
    <ModuleFrame workspace={workspace}>
      <AnalystView
        workspace={workspace}
        status={analystStatus({ mode: "live", configured, ai: workspace.ai })}
        starters={starterQuestions(workspace)}
        turns={history.turns.map((t) => ({ id: t.id, question: t.question, answer: t.answer }))}
        conversationId={history.conversationId}
      />
    </ModuleFrame>
  );
}
