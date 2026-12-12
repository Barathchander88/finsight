/**
 * The shape every analyst answer takes, whether it came from FinSight's fixed
 * calculations or from an AI provider. The provider is asked for exactly this
 * JSON (structured output) and its reply is validated again here before it
 * reaches the screen.
 */
import { z } from "zod";
import { answerChartSchema, answerLinkSchema, answerTableSchema, assistantContextSchema } from "@/lib/assistant/schema";

export const ANSWER_SOURCES = ["computed", "ai"] as const;
export type AnswerSource = (typeof ANSWER_SOURCES)[number];

export const SOURCE_LABELS: Record<AnswerSource, string> = {
  computed: "Worked out from your records by fixed rules",
  ai: "AI explanation of your figures",
};

export const MAX_QUESTION_LENGTH = 500;

export const questionSchema = z
  .string()
  .transform((v) =>
    v
      .replace(/[\u0000-\u001f\u007f]+/g, " ")
      .replace(/\s+/g, " ")
      .trim(),
  )
  .pipe(z.string().min(2, "Type a question").max(MAX_QUESTION_LENGTH, `Keep questions under ${MAX_QUESTION_LENGTH} characters`));

/** What the provider must return. */
export const providerAnswerSchema = z.object({
  answer: z.string().min(1).max(4000),
  figuresUsed: z.array(z.object({ label: z.string().max(120), value: z.string().max(60) })).max(12),
  caveats: z.array(z.string().max(300)).max(6),
  followUps: z.array(z.string().max(160)).max(4),
});
export type ProviderAnswer = z.infer<typeof providerAnswerSchema>;

/** What the UI shows. */
export const analystAnswerSchema = providerAnswerSchema.extend({
  source: z.enum(ANSWER_SOURCES),
  /** The question was understood (computed answers) or answered (AI). */
  matched: z.boolean(),
  /** Ask FinSight extras: a compact table, a small chart, the working, a link and the follow-up context. */
  table: answerTableSchema.optional(),
  chart: answerChartSchema.optional(),
  slip: z.array(z.string().max(300)).max(10).optional(),
  link: answerLinkSchema.optional(),
  context: assistantContextSchema.optional(),
});
export type AnalystAnswer = z.infer<typeof analystAnswerSchema>;

/**
 * JSON Schema for the provider's structured output. Written by hand to stay
 * inside what structured outputs accept (no min/max lengths), with
 * additionalProperties: false everywhere.
 */
export const PROVIDER_ANSWER_JSON_SCHEMA = {
  type: "object",
  additionalProperties: false,
  required: ["answer", "figuresUsed", "caveats", "followUps"],
  properties: {
    answer: { type: "string", description: "Plain-language answer, at most about 120 words." },
    figuresUsed: {
      type: "array",
      description: "Each figure quoted in the answer, copied exactly from the context.",
      items: {
        type: "object",
        additionalProperties: false,
        required: ["label", "value"],
        properties: { label: { type: "string" }, value: { type: "string" } },
      },
    },
    caveats: { type: "array", items: { type: "string" }, description: "Missing data or limits of the answer." },
    followUps: { type: "array", items: { type: "string" }, description: "Up to three short follow-up questions." },
  },
} as const;
