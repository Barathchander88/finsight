"use server";

/**
 * Ask FinSight's server actions. Every question is answered first by FinSight's
 * own question engine (src/lib/assistant): fixed rules over the user's
 * workspace, run here on the server, with no network call. The dormant AI
 * provider is used only for questions the engine couldn't understand, and only
 * when the server has a key AND FINSIGHT_AI_ENABLED=1 AND the user switched AI
 * on and consented; see src/lib/ai/provider.ts. History is stored only when the
 * user's retention setting allows it, and holds the answer text and what it
 * showed, never the workspace.
 */
import { buildAnalystContext } from "@/lib/ai/context";
import { pairTurns } from "@/lib/ai/history";
import { aiAvailable } from "@/lib/ai/available";
import { askProvider, type HistoryTurn } from "@/lib/ai/provider";
import { allowRequest } from "@/lib/ai/rate-limit";
import { keepsHistory } from "@/lib/ai/retention";
import { type AnalystAnswer, questionSchema } from "@/lib/ai/schema";
import { analystStatus } from "@/lib/ai/status";
import { askFinSight } from "@/lib/assistant/engine";
import { type AssistantContext, assistantContextSchema } from "@/lib/assistant/schema";
import { isPreviewEnabled } from "@/lib/dev/preview";
import { demoWorkspace } from "@/lib/dev/demo-data";
import { DEFAULT_TIMEZONE, todayIn } from "@/lib/finance/dates";
import type { ActionResult } from "@/lib/validation/common";
import { uuidString } from "@/lib/validation/common";
import { requireWorkspace } from "@/services/workspace";
import { withUser } from "./_shared";

/** Questions per user per minute (computed and AI together), and AI calls per minute. */
const QUESTIONS_PER_MINUTE = 12;
const AI_CALLS_PER_MINUTE = 4;
/** Preview questions per minute across all visitors (the preview has no users). */
const PREVIEW_QUESTIONS_PER_MINUTE = 120;

/** The previous answer's context, sent back by the browser for follow-ups. Anything invalid is ignored. */
function previousContext(raw: unknown): AssistantContext | null {
  if (raw === undefined || raw === null) return null;
  const parsed = assistantContextSchema.safeParse(raw);
  return parsed.success ? parsed.data : null;
}

export interface AskResult {
  answer: AnalystAnswer;
  conversationId: string | null;
}

export async function askAnalystAction(question: unknown, conversationId?: unknown, context?: unknown): Promise<ActionResult<AskResult>> {
  return withUser<AskResult>(async ({ user, supabase }) => {
    const q = questionSchema.safeParse(question);
    if (!q.success) return { ok: false, error: q.error.issues[0]?.message ?? "Type a question" };
    const convId =
      conversationId === undefined || conversationId === null
        ? null
        : uuidString.safeParse(conversationId).success
          ? (conversationId as string)
          : null;

    if (!allowRequest(`q:${user.id}`, QUESTIONS_PER_MINUTE))
      return { ok: false, error: "That's a lot of questions at once. Wait a minute and try again." };

    const w = await requireWorkspace();
    const status = analystStatus({ mode: "live", configured: await aiAvailable(), ai: w.ai });

    let answer = askFinSight(q.data, w, { previous: previousContext(context) });
    if (!answer.matched && status === "ready") {
      const ctx = buildAnalystContext(w);
      // Backed by the database when history is kept, so the limit survives restarts.
      if (keepsHistory(w.ai.retention)) {
        const since = new Date(Date.now() - 60_000).toISOString();
        const { count } = await supabase
          .from("ai_messages")
          .select("id", { count: "exact", head: true })
          .eq("role", "assistant")
          .gte("created_at", since);
        if ((count ?? 0) >= AI_CALLS_PER_MINUTE)
          return { ok: false, error: "AI questions are limited to a few a minute. Try again shortly." };
      }
      if (!allowRequest(`ai:${user.id}`, AI_CALLS_PER_MINUTE))
        return { ok: false, error: "AI questions are limited to a few a minute. Try again shortly." };

      let history: HistoryTurn[] = [];
      if (convId && keepsHistory(w.ai.retention)) {
        const { data } = await supabase
          .from("ai_messages")
          .select("id, role, content, context_metadata, created_at")
          .eq("conversation_id", convId)
          .order("created_at", { ascending: false })
          .limit(6);
        history = pairTurns([...(data ?? [])].reverse()).flatMap((t) => [
          { role: "user" as const, content: t.question },
          { role: "assistant" as const, content: t.answer.answer },
        ]);
      }
      const result = await askProvider(ctx, q.data, history);
      if (!result.ok) {
        answer = { ...answer, caveats: [result.error, ...answer.caveats].slice(0, 6) };
      } else {
        answer = { ...result.answer, source: "ai", matched: true };
      }
    }

    if (!keepsHistory(w.ai.retention)) return { ok: true, data: { answer, conversationId: null } };

    let id = convId;
    if (id) {
      const { data } = await supabase
        .from("ai_conversations")
        .update({ updated_at: new Date().toISOString() })
        .eq("id", id)
        .select("id")
        .maybeSingle();
      if (!data) id = null;
    }
    if (!id) {
      const { data, error } = await supabase
        .from("ai_conversations")
        .insert({ user_id: user.id, title: q.data.slice(0, 120) })
        .select("id")
        .single();
      if (error || !data) return { ok: true, data: { answer, conversationId: null } };
      id = data.id as string;
    }
    const metadata = {
      source: answer.source,
      figuresUsed: answer.figuresUsed,
      caveats: answer.caveats,
      table: answer.table,
      chart: answer.chart,
      slip: answer.slip,
      link: answer.link,
      period: w.settings.today.slice(0, 7),
    };
    await supabase.from("ai_messages").insert([
      { conversation_id: id, user_id: user.id, role: "user", content: q.data, context_metadata: {} },
      { conversation_id: id, user_id: user.id, role: "assistant", content: answer.answer.slice(0, 20_000), context_metadata: metadata },
    ]);
    return { ok: true, data: { answer, conversationId: id } };
  });
}

/**
 * The preview's questions: answered by the same engine from the fictional
 * sample records. No session, nothing read from or written to a database.
 */
export async function askPreviewAction(question: unknown, context?: unknown): Promise<ActionResult<AskResult>> {
  if (!isPreviewEnabled()) return { ok: false, error: "The preview is switched off on this server." };
  const q = questionSchema.safeParse(question);
  if (!q.success) return { ok: false, error: q.error.issues[0]?.message ?? "Type a question" };
  if (!allowRequest("q:preview", PREVIEW_QUESTIONS_PER_MINUTE))
    return { ok: false, error: "That's a lot of questions at once. Wait a minute and try again." };
  const w = demoWorkspace(todayIn(DEFAULT_TIMEZONE));
  return { ok: true, data: { answer: askFinSight(q.data, w, { previous: previousContext(context) }), conversationId: null } };
}

export async function clearAnalystHistoryAction(): Promise<ActionResult> {
  return withUser(async ({ user, supabase }) => {
    const { error } = await supabase.from("ai_conversations").delete().eq("user_id", user.id);
    if (error) return { ok: false, error: "History couldn't be cleared. Try again." };
    return { ok: true, message: "Analyst history cleared" };
  });
}

export interface AnalystExport {
  exportedAt: string;
  conversations: Array<{
    id: string;
    title: string;
    createdAt: string;
    messages: Array<{ role: string; content: string; createdAt: string; source?: unknown }>;
  }>;
}

export async function exportAnalystHistoryAction(): Promise<ActionResult<AnalystExport>> {
  return withUser<AnalystExport>(async ({ supabase }) => {
    const [{ data: convs, error: e1 }, { data: msgs, error: e2 }] = await Promise.all([
      supabase.from("ai_conversations").select("id, title, created_at").order("created_at", { ascending: true }).limit(1000),
      supabase
        .from("ai_messages")
        .select("conversation_id, role, content, context_metadata, created_at")
        .order("created_at", { ascending: true })
        .limit(5000),
    ]);
    if (e1 || e2) return { ok: false, error: "History couldn't be exported. Try again." };
    const byConv = new Map<string, AnalystExport["conversations"][number]["messages"]>();
    for (const m of msgs ?? []) {
      const list = byConv.get(m.conversation_id as string) ?? [];
      list.push({
        role: m.role as string,
        content: m.content as string,
        createdAt: m.created_at as string,
        source: (m.context_metadata as Record<string, unknown> | null)?.source,
      });
      byConv.set(m.conversation_id as string, list);
    }
    return {
      ok: true,
      data: {
        exportedAt: new Date().toISOString(),
        conversations: (convs ?? []).map((c) => ({
          id: c.id as string,
          title: c.title as string,
          createdAt: c.created_at as string,
          messages: byConv.get(c.id as string) ?? [],
        })),
      },
    };
  });
}
