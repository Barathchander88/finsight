/** Whether the analyst can use an AI provider for this user, in words the UI can show. */
import type { WorkspaceAiSettings } from "@/lib/workspace/types";

export type AnalystStatus = "preview" | "not-connected" | "unsupported-provider" | "off" | "needs-consent" | "ready";

export function analystStatus(input: { mode: "live" | "preview"; configured: boolean; ai: WorkspaceAiSettings }): AnalystStatus {
  if (input.mode === "preview") return "preview";
  if (!input.configured) return "not-connected";
  if (input.ai.provider !== "anthropic") return "unsupported-provider";
  if (!input.ai.enabled) return "off";
  if (!input.ai.consentAt) return "needs-consent";
  return "ready";
}

/**
 * Copy for the optional AI provider. Ask FinSight's own engine answers every
 * question it understands without it; this only describes what happens to the
 * rest, so the page shows it as a footnote.
 */
export const STATUS_COPY: Record<AnalystStatus, { title: string; body: string }> = {
  preview: {
    title: "Preview",
    body: "Answers come from FinSight's fixed rules over the sample records. Nothing is saved.",
  },
  "not-connected": {
    title: "not set up",
    body: "This server has no AI provider key. Every answer comes from FinSight's fixed rules, and nothing is sent anywhere.",
  },
  "unsupported-provider": {
    title: "provider not available",
    body: "Only Anthropic (Claude) is supported. Until you choose it, questions FinSight can't answer by rules stay unanswered.",
  },
  off: {
    title: "off",
    body: "Every answer comes from FinSight's fixed rules. You can switch on an AI provider for questions the rules don't cover.",
  },
  "needs-consent": {
    title: "needs your consent",
    body: "Agree in Settings to send summarised figures to the AI provider for questions the rules don't cover. Until then nothing is sent.",
  },
  ready: {
    title: "on",
    body: "Questions FinSight's rules can't answer are sent to Claude with your summarised figures only. Everything else stays on FinSight's server.",
  },
};
