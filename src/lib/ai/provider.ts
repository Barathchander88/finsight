import "server-only";

/**
 * The AI provider adapter (Anthropic Claude, Messages API over HTTPS).
 *
 * OFF BY DEFAULT. It makes a network call only when ALL of these hold:
 *   1. ANTHROPIC_API_KEY is set on the server (never NEXT_PUBLIC_),
 *   2. FINSIGHT_AI_ENABLED=1 is set on the server (a second, deliberate switch,
 *      so a key present for another reason never starts spending),
 *   3. the user switched AI analysis on and consented in Settings
 *      (checked by the caller through analystStatus()).
 * Every call is billed to the key's owner.
 *
 * Plain fetch is used because the project adds no dependencies; the request
 * follows the Messages API shape with structured output. The default model is
 * the lowest-cost tier; FINSIGHT_AI_MODEL overrides it.
 */
import type { AnalystContext } from "./context";
import { ANALYST_SYSTEM_PROMPT, withFigureCheck } from "./guardrails";
import { PROVIDER_ANSWER_JSON_SCHEMA, type ProviderAnswer, providerAnswerSchema } from "./schema";

const API_URL = "https://api.anthropic.com/v1/messages";
const DEFAULT_MODEL = "claude-haiku-5-5";

export function isAiConfigured(): boolean {
  return Boolean(process.env.ANTHROPIC_API_KEY?.trim()) && process.env.FINSIGHT_AI_ENABLED === "1";
}

export type ProviderResult = { ok: true; answer: ProviderAnswer; model: string } | { ok: false; error: string };

export interface HistoryTurn {
  role: "user" | "assistant";
  content: string;
}

/** The request body, built separately so tests can inspect it without a network call. */
export function buildProviderRequest(ctx: AnalystContext, question: string, history: readonly HistoryTurn[] = []) {
  const recent = history.slice(-6);
  return {
    model: process.env.FINSIGHT_AI_MODEL?.trim() || DEFAULT_MODEL,
    // Answers are short; a low cap keeps each call cheap and bounded.
    max_tokens: 2_000,
    output_config: {
      format: { type: "json_schema", schema: PROVIDER_ANSWER_JSON_SCHEMA },
    },
    system: ANALYST_SYSTEM_PROMPT,
    messages: [
      ...recent.map((t) => ({ role: t.role, content: t.content })),
      {
        role: "user",
        content: `<context>\n${JSON.stringify(ctx)}\n</context>\n\n<question>\n${question}\n</question>`,
      },
    ],
  };
}

export async function askProvider(ctx: AnalystContext, question: string, history: readonly HistoryTurn[] = []): Promise<ProviderResult> {
  const key = process.env.ANTHROPIC_API_KEY?.trim();
  if (!key || !isAiConfigured()) return { ok: false, error: "The AI provider isn't connected." };

  let response: Response;
  try {
    response = await fetch(API_URL, {
      method: "POST",
      headers: {
        "content-type": "application/json",
        "x-api-key": key,
        "anthropic-version": "2026-10-21",
      },
      body: JSON.stringify(buildProviderRequest(ctx, question, history)),
      signal: AbortSignal.timeout(90_000),
      cache: "no-store",
    });
  } catch {
    return { ok: false, error: "The AI provider didn't respond. Try again in a moment." };
  }

  if (response.status === 429) return { ok: false, error: "The AI provider is busy. Try again in a minute." };
  if (response.status === 401 || response.status === 403) return { ok: false, error: "The AI provider rejected the server's key." };
  if (!response.ok) return { ok: false, error: "The AI provider returned an error. Try again later." };

  const body = (await response.json().catch(() => null)) as {
    model?: string;
    stop_reason?: string;
    content?: Array<{ type: string; text?: string }>;
  } | null;
  if (!body) return { ok: false, error: "The AI provider's reply couldn't be read." };
  if (body.stop_reason === "refusal")
    return { ok: false, error: "The AI declined to answer that. Try rephrasing the question about your figures." };
  if (body.stop_reason === "max_tokens") return { ok: false, error: "The AI's answer was cut off. Try a narrower question." };

  const text = (body.content ?? [])
    .filter((b) => b.type === "text" && typeof b.text === "string")
    .map((b) => b.text)
    .join("");
  let json: unknown;
  try {
    json = JSON.parse(text);
  } catch {
    return { ok: false, error: "The AI's answer wasn't in the expected format." };
  }
  const parsed = providerAnswerSchema.safeParse(json);
  if (!parsed.success) return { ok: false, error: "The AI's answer wasn't in the expected format." };
  return { ok: true, answer: withFigureCheck(parsed.data, ctx), model: body.model ?? DEFAULT_MODEL };
}
