/**
 * Shapes Ask FinSight adds to an answer (table, chart, working, link) and the
 * small follow-up context the browser sends back with the next question.
 * The context is validated on the server like any other input.
 */
import { z } from "zod";
import { isIsoDate } from "@/lib/finance/dates";

export const INTENTS = [
  "help",
  "spend",
  "income",
  "savings",
  "compare",
  "trend",
  "top",
  "unusual",
  "find",
  "budgets",
  "bills",
  "subscriptions",
  "pay",
  "cash",
  "outlook",
  "goals",
  "goal-when",
  "debts",
  "debt-payoff",
  "what-if",
  "afford",
  "investments",
] as const;
export type Intent = (typeof INTENTS)[number];

const ref = z.object({ id: z.string().min(1).max(200), name: z.string().min(1).max(120) });
const isoDate = z.string().refine(isIsoDate, "Invalid date");

export const assistantContextSchema = z.object({
  intent: z.enum(INTENTS),
  category: ref.optional(),
  merchant: ref.optional(),
  account: ref.optional(),
  goal: ref.optional(),
  debt: ref.optional(),
  range: z.object({ start: isoDate, end: isoDate, label: z.string().max(120), wholeMonth: z.boolean() }).optional(),
  metric: z.enum(["spend", "income"]).optional(),
});
export type AssistantContext = z.infer<typeof assistantContextSchema>;

export const answerTableSchema = z.object({
  columns: z.array(z.string().max(40)).min(1).max(6),
  rows: z.array(z.array(z.string().max(160)).max(6)).max(12),
  /** Columns holding amounts (right-aligned). */
  numeric: z.array(z.number().int().min(0).max(5)).max(6).default([]),
});
export type AnswerTable = z.infer<typeof answerTableSchema>;

export const answerChartSchema = z.object({
  title: z.string().max(120),
  summary: z.string().max(300),
  seriesLabel: z.string().max(60),
  points: z
    .array(z.object({ label: z.string().max(40), minor: z.number().int() }))
    .min(2)
    .max(24),
});
export type AnswerChart = z.infer<typeof answerChartSchema>;

export const answerLinkSchema = z.object({
  /** In-app path; the browser adds /preview while browsing the preview. */
  href: z.string().startsWith("/").max(500),
  label: z.string().max(60),
});
export type AnswerLink = z.infer<typeof answerLinkSchema>;
