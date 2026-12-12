import "server-only";

/** Reading and pruning the user's stored analyst conversations. RLS scopes every query to the caller. */
import type { createClient } from "@/lib/supabase/server";
import { type Retention, retentionCutoff } from "./retention";
import { type AnalystAnswer, analystAnswerSchema } from "./schema";

type Supabase = Awaited<ReturnType<typeof createClient>>;

export interface StoredTurn {
  id: string;
  question: string;
  answer: AnalystAnswer;
  createdAt: string;
}

/** Deletes conversations and messages older than the user's retention setting. */
export async function purgeExpiredHistory(supabase: Supabase, userId: string, retention: Retention): Promise<void> {
  const cutoff = retentionCutoff(retention);
  if (cutoff === null) return;
  if (cutoff === "all") {
    await supabase.from("ai_conversations").delete().eq("user_id", userId);
    return;
  }
  await supabase.from("ai_messages").delete().eq("user_id", userId).lt("created_at", cutoff);
  await supabase.from("ai_conversations").delete().eq("user_id", userId).lt("updated_at", cutoff);
}

/** The most recent conversation as question/answer pairs, oldest first. */
export async function loadLatestConversation(supabase: Supabase): Promise<{ conversationId: string | null; turns: StoredTurn[] }> {
  const { data: conv } = await supabase
    .from("ai_conversations")
    .select("id")
    .order("updated_at", { ascending: false })
    .limit(1)
    .maybeSingle();
  if (!conv) return { conversationId: null, turns: [] };
  const { data: rows } = await supabase
    .from("ai_messages")
    .select("id, role, content, context_metadata, created_at")
    .eq("conversation_id", conv.id)
    .order("created_at", { ascending: true })
    .limit(40);
  return { conversationId: conv.id as string, turns: pairTurns(rows ?? []) };
}

/** Rebuilds question/answer pairs from stored rows (user row followed by assistant row). */
export function pairTurns(rows: ReadonlyArray<Record<string, unknown>>): StoredTurn[] {
  const turns: StoredTurn[] = [];
  let pending: { id: string; content: string } | null = null;
  for (const r of rows) {
    if (r.role === "user") {
      pending = { id: String(r.id), content: String(r.content) };
      continue;
    }
    if (r.role !== "assistant" || !pending) continue;
    const meta = (r.context_metadata ?? {}) as Record<string, unknown>;
    const parsed = analystAnswerSchema.safeParse({
      answer: r.content,
      figuresUsed: meta.figuresUsed ?? [],
      caveats: meta.caveats ?? [],
      table: meta.table ?? undefined,
      chart: meta.chart ?? undefined,
      slip: meta.slip ?? undefined,
      link: meta.link ?? undefined,
      followUps: [],
      source: meta.source ?? "computed",
      matched: true,
    });
    if (parsed.success) turns.push({ id: pending.id, question: pending.content, answer: parsed.data, createdAt: String(r.created_at) });
    pending = null;
  }
  return turns;
}
