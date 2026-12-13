/**
 * When to show the one-time "Turn on notifications" pop-up. Stored per device
 * in localStorage (finsight:push-prompt), so Reset this phone starts it over.
 * Shown at most MAX_ASKS times, at least SNOOZE_MS apart.
 */
/** Link straight to the switch (Settings scrolls to ?section=). */
export const PUSH_SETTINGS_LINK = "/settings?section=notifications";

export const PROMPT_KEY = "finsight:push-prompt";
export const MAX_ASKS = 3;
export const SNOOZE_MS = 3 * 24 * 60 * 60 * 1000;

export interface PromptMemory {
  asks: number; // times "Maybe later" was chosen
  nextAt: number; // epoch ms before which it stays hidden
}

const EMPTY: PromptMemory = { asks: 0, nextAt: 0 };

export function readPromptMemory(raw: string | null): PromptMemory {
  if (!raw) return EMPTY;
  try {
    const v = JSON.parse(raw) as Partial<PromptMemory>;
    const asks = Number.isInteger(v.asks) && (v.asks as number) >= 0 ? (v.asks as number) : 0;
    const nextAt = typeof v.nextAt === "number" && Number.isFinite(v.nextAt) ? v.nextAt : 0;
    return { asks, nextAt };
  } catch {
    return EMPTY;
  }
}

export function shouldShowPrompt(memory: PromptMemory, now: number): boolean {
  return memory.asks < MAX_ASKS && now >= memory.nextAt;
}

export function snoozePrompt(memory: PromptMemory, now: number): PromptMemory {
  return { asks: memory.asks + 1, nextAt: now + SNOOZE_MS };
}
