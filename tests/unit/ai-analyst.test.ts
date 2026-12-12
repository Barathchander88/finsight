/**
 * The AI Analyst without any AI: the context sent to a provider, the computed
 * answers, the answer schema and the guardrails. No network call is made.
 */
import { afterEach, describe, expect, it, vi } from "vitest";
import { buildAnalystContext } from "@/lib/ai/context";
import { computedAnswer, parseAmount } from "@/lib/ai/computed";
import { contextAmounts, unverifiedAmounts, withFigureCheck } from "@/lib/ai/guardrails";
import { pairTurns } from "@/lib/ai/history";
import { askProvider, buildProviderRequest, isAiConfigured } from "@/lib/ai/provider";
import { allowRequest } from "@/lib/ai/rate-limit";
import { keepsHistory, retentionCutoff } from "@/lib/ai/retention";
import { analystAnswerSchema, providerAnswerSchema, questionSchema } from "@/lib/ai/schema";
import { analystStatus } from "@/lib/ai/status";
import { demoWorkspace } from "@/lib/dev/demo-data";
import type { IsoDate } from "@/lib/finance/dates";
import { notificationPrefsFromProfile, notificationPrefsSchema } from "@/lib/validation/preferences";
import type { Workspace } from "@/lib/workspace/types";

const today = "2026-12-11" as IsoDate;
const base = demoWorkspace(today);
// Give the sample records private details that must never reach the context.
const w: Workspace = {
  ...base,
  user: { name: "Demo", email: "secret-person@example.com" },
  accounts: base.accounts.map((a, i) => ({ ...a, institution: `PrivateBank${i}` })),
  transactions: base.transactions.map((t, i) => ({
    ...t,
    notes: `note-${i}-confidential`,
    externalReference: `REF${i}XYZ`,
    tags: [`tag-${i}-private`],
  })),
};
const ctx = buildAnalystContext(w);
const json = JSON.stringify(ctx);
const ask = (q: string) => computedAnswer(q, ctx);

describe("analyst context", () => {
  it("holds computed figures only: no notes, references, tags, institutions or email", () => {
    expect(json).not.toMatch(/confidential|REF\d+XYZ|-private|PrivateBank|secret-person/);
    // Transaction titles are not included either (titles that are also category,
    // commitment or income-source names may appear as those).
    const allowed = new Set([...w.categories.map((c) => c.name), ...w.rules.map((r) => r.title), ...w.incomeSources.map((s) => s.name)]);
    for (const t of w.transactions) {
      if (!allowed.has(t.title) && t.title.length > 4) expect(json).not.toContain(`"${t.title}"`);
    }
  });

  it("matches the engine's figures for the month", () => {
    expect(ctx.thisMonth.label).toBe("December 2026");
    expect(ctx.thisMonth.expenses.minor).toBe(16_200_00);
    expect(ctx.categoriesThisMonth[0]?.name).toBe("Housing");
    expect(ctx.budgets.find((b) => b.name === "Food")?.used).toBe("80%");
    expect(ctx.cash.available.minor).toBe(53_800_00);
    expect(ctx.forecast30).not.toBeNull();
    expect(ctx.knownCategories.length).toBeGreaterThan(5);
  });

  it("states what is missing for an empty workspace", () => {
    const empty = buildAnalystContext({
      ...w,
      accounts: [],
      transactions: [],
      budgets: [],
      incomeSources: [],
      holdings: [],
      goals: [],
      liabilities: [],
    });
    expect(empty.forecast30).toBeNull();
    expect(empty.investments).toBeNull();
    expect(empty.dataNotes.join(" ")).toMatch(/No accounts/);
    expect(computedAnswer("how much cash will I have in 30 days", empty).answer).toMatch(/no forecast/i);
    expect(computedAnswer("how are my budgets doing", empty).answer).toMatch(/haven't set any budgets/);
    expect(computedAnswer("show my investments", empty).answer).toMatch(/No investments/);
    expect(computedAnswer("what is my biggest category", empty).answer).toMatch(/no posted spending/);
    expect(computedAnswer("when is my salary due", empty).answer).toMatch(/No scheduled pay/);
    expect(computedAnswer("my goals", empty).answer).toMatch(/haven't set any savings goals/);
    expect(computedAnswer("my debts", empty).answer).toMatch(/No debts/);
  });
});

describe("computed answers (not AI)", () => {
  it("answers category spending this month and last month", () => {
    const a = ask("How much did I spend on food this month?");
    expect(a.source).toBe("computed");
    expect(a.matched).toBe(true);
    expect(a.answer).toContain("₹4,000.00 on Food in December 2026");
    expect(ask("how much did I spend on Food last month?").answer).toContain("November 2026");
  });

  it("answers for a category with no spending and for total spending", () => {
    const named = ctx.knownCategories.find(
      (n) => !ctx.categoriesThisMonth.some((c) => c.name === n || c.children.some((x) => x.name === n)),
    );
    expect(ask(`how much did I spend on ${named}`).answer).toMatch(/No posted spending/);
    expect(ask("how much have I spent?").answer).toContain("₹16,200.00");
  });

  it("answers savings rate, biggest category, bills, outlook, cash, income, goals, debts, investments", () => {
    expect(ask("what's my savings rate").figuresUsed.map((f) => f.label)).toContain("Spending");
    expect(ask("what is my biggest spending category?").answer).toMatch(/^Housing is your biggest category/);
    expect(ask("where did my money go").matched).toBe(true);
    expect(ask("what bills are coming up").answer).toMatch(/due in the next 30 days/);
    expect(ask("how much cash will I have in 30 days").figuresUsed[0]?.value).toBe("₹53,800.00");
    expect(ask("what's my balance").answer).toContain("₹53,800.00");
    expect(ask("how much income this month").answer).toMatch(/income in December 2026/);
    expect(ask("how are my goals").answer).toMatch(/Emergency/i);
    expect(ask("how much debt do I have").answer).toMatch(/You owe/);
    expect(ask("how are my investments").answer).toContain("₹10,000.00");
  });

  it("answers budget questions, overall and by name", () => {
    expect(ask("how are my budgets doing?").figuresUsed.length).toBe(ctx.budgets.length);
    const food = ask("food budget");
    expect(food.figuresUsed).toHaveLength(1);
    expect(food.answer).toMatch(/^Food: ₹4,000.00 of ₹5,000.00 used \(80%\)/);
  });

  it("answers pay questions", () => {
    expect(ask("When is my salary due?").answer).toMatch(/Acme Technologies/);
  });

  it("answers affordability with arithmetic and says it is not advice", () => {
    const a = ask("Can I afford ₹15,000?");
    expect(a.figuresUsed.find((f) => f.label === "Purchase")?.value).toBe("₹15,000.00");
    expect(a.caveats.join(" ")).toMatch(/not financial advice/);
    const huge = ask("can I afford 10 crore");
    expect(huge.answer).toMatch(/below zero/);
    expect(ask("can I afford it?").matched).toBe(false);
  });

  it("says plainly when it can't answer", () => {
    const a = ask("write me a poem");
    expect(a.matched).toBe(false);
    expect(a.source).toBe("computed");
    expect(a.followUps.length).toBeGreaterThan(0);
  });

  it("parses amounts in Indian and short forms, ignoring years and small numbers", () => {
    expect(parseAmount("₹15,000")).toBe(1_500_000);
    expect(parseAmount("15k")).toBe(1_500_000);
    expect(parseAmount("1.5 lakh")).toBe(15_000_000);
    expect(parseAmount("2 crore")).toBe(2_000_000_000);
    expect(parseAmount("Rs. 499.50")).toBe(49_950);
    expect(parseAmount("in 2026 for 3 days")).toBeNull();
    expect(parseAmount("rs 50")).toBe(5_000);
  });
});

describe("answer schema and question validation", () => {
  it("validates provider output and rejects extra or missing fields", () => {
    const good = { answer: "ok", figuresUsed: [{ label: "Spending", value: "₹1.00" }], caveats: [], followUps: [] };
    expect(providerAnswerSchema.safeParse(good).success).toBe(true);
    expect(providerAnswerSchema.safeParse({ answer: "" }).success).toBe(false);
    expect(analystAnswerSchema.safeParse({ ...good, source: "ai", matched: true }).success).toBe(true);
    expect(analystAnswerSchema.safeParse({ ...good, source: "magic", matched: true }).success).toBe(false);
  });

  it("cleans and limits questions", () => {
    expect(questionSchema.parse("  how\u0000 much   now ")).toBe("how much now");
    expect(questionSchema.safeParse("a").success).toBe(false);
    expect(questionSchema.safeParse("x".repeat(501)).success).toBe(false);
  });
});

describe("guardrails", () => {
  it("flags amounts that aren't in the computed figures", () => {
    expect(contextAmounts(ctx).has(16_200_00)).toBe(true);
    const answer = {
      answer: "You spent ₹16,200.00, not ₹99,999.",
      figuresUsed: [{ label: "x", value: "Rs 4,000" }],
      caveats: [],
      followUps: [],
    };
    expect(unverifiedAmounts(answer, ctx)).toEqual(["₹99,999"]);
    const checked = withFigureCheck(answer, ctx);
    expect(checked.caveats[0]).toMatch(/Check ₹99,999/);
    const clean = { ...answer, answer: "You spent ₹16,200.00." };
    expect(withFigureCheck(clean, ctx)).toBe(clean);
  });
});

describe("provider adapter (no network)", () => {
  afterEach(() => {
    vi.unstubAllEnvs();
    vi.restoreAllMocks();
  });

  it("is off unless both the key and the switch are set", () => {
    vi.stubEnv("ANTHROPIC_API_KEY", "");
    vi.stubEnv("FINSIGHT_AI_ENABLED", "1");
    expect(isAiConfigured()).toBe(false);
    vi.stubEnv("ANTHROPIC_API_KEY", "test-key-not-real");
    vi.stubEnv("FINSIGHT_AI_ENABLED", "");
    expect(isAiConfigured()).toBe(false);
    vi.stubEnv("FINSIGHT_AI_ENABLED", "1");
    expect(isAiConfigured()).toBe(true);
  });

  it("never calls the network when not configured", async () => {
    vi.stubEnv("ANTHROPIC_API_KEY", "");
    const fetchSpy = vi.spyOn(globalThis, "fetch");
    const result = await askProvider(ctx, "anything");
    expect(result.ok).toBe(false);
    expect(fetchSpy).not.toHaveBeenCalled();
  });

  it("builds a structured-output request holding the context and question only", () => {
    const body = buildProviderRequest(ctx, "Why did spending rise?", [
      { role: "user", content: "hi" },
      { role: "assistant", content: "hello" },
    ]);
    expect(body.model).toBe("claude-haiku-5-5");
    expect(body).not.toHaveProperty("fallbacks");
    expect(body.max_tokens).toBeLessThanOrEqual(2_000);
    expect(body.output_config.format.type).toBe("json_schema");
    expect(body.messages).toHaveLength(3);
    const last = body.messages.at(-1)!.content;
    expect(last).toContain("<question>\nWhy did spending rise?");
    expect(last).not.toMatch(/confidential|REF\d+XYZ|PrivateBank/);
    expect(body.system).toMatch(/Answer only from the context/);
  });

  it("parses a valid reply and refuses a malformed one (mocked fetch)", async () => {
    vi.stubEnv("ANTHROPIC_API_KEY", "test-key-not-real");
    vi.stubEnv("FINSIGHT_AI_ENABLED", "1");
    const reply = (content: string, stop = "end_turn", status = 200) =>
      new Response(JSON.stringify({ model: "claude-opus-5-5", stop_reason: stop, content: [{ type: "text", text: content }] }), { status });
    const good = JSON.stringify({ answer: "You spent ₹16,200.00.", figuresUsed: [], caveats: [], followUps: [] });
    vi.spyOn(globalThis, "fetch").mockResolvedValueOnce(reply(good));
    const ok = await askProvider(ctx, "q");
    expect(ok.ok && ok.answer.answer).toBe("You spent ₹16,200.00.");
    vi.spyOn(globalThis, "fetch").mockResolvedValueOnce(reply("not json"));
    expect((await askProvider(ctx, "q")).ok).toBe(false);
    vi.spyOn(globalThis, "fetch").mockResolvedValueOnce(reply(good, "refusal"));
    expect(await askProvider(ctx, "q")).toEqual({ ok: false, error: expect.stringMatching(/declined/) });
    vi.spyOn(globalThis, "fetch").mockResolvedValueOnce(reply("{}", "end_turn", 429));
    expect(await askProvider(ctx, "q")).toEqual({ ok: false, error: expect.stringMatching(/busy/) });
    vi.spyOn(globalThis, "fetch").mockRejectedValueOnce(new Error("offline"));
    expect(await askProvider(ctx, "q")).toEqual({ ok: false, error: expect.stringMatching(/didn't respond/) });
  });
});

describe("status, retention, history and limits", () => {
  const ai = { enabled: true, consentAt: "2026-12-01T00:00:00Z", provider: "anthropic" as const, retention: "30_days" as const };

  it("reports why the analyst is or isn't using AI", () => {
    expect(analystStatus({ mode: "preview", configured: true, ai })).toBe("preview");
    expect(analystStatus({ mode: "live", configured: false, ai })).toBe("not-connected");
    expect(analystStatus({ mode: "live", configured: true, ai: { ...ai, provider: "openai" } })).toBe("unsupported-provider");
    expect(analystStatus({ mode: "live", configured: true, ai: { ...ai, enabled: false } })).toBe("off");
    expect(analystStatus({ mode: "live", configured: true, ai: { ...ai, consentAt: null } })).toBe("needs-consent");
    expect(analystStatus({ mode: "live", configured: true, ai })).toBe("ready");
  });

  it("computes retention cut-offs", () => {
    const now = new Date("2026-12-11T00:00:00Z");
    expect(retentionCutoff("none", now)).toBe("all");
    expect(retentionCutoff("until_deleted", now)).toBeNull();
    expect(retentionCutoff("30_days", now)).toBe("2026-11-11T00:00:00.000Z");
    expect(retentionCutoff("90_days", now)).toBe("2026-09-12T00:00:00.000Z");
    expect(keepsHistory("none")).toBe(false);
  });

  it("rebuilds question/answer pairs from stored rows", () => {
    const turns = pairTurns([
      { id: "1", role: "user", content: "q1", created_at: "a" },
      { id: "2", role: "assistant", content: "a1", context_metadata: { source: "ai", figuresUsed: [], caveats: ["c"] }, created_at: "b" },
      { id: "3", role: "assistant", content: "orphan", created_at: "c" },
    ]);
    expect(turns).toHaveLength(1);
    expect(turns[0]).toMatchObject({ question: "q1", answer: { answer: "a1", source: "ai", caveats: ["c"] } });
  });

  it("limits requests per minute", () => {
    const key = `test-${Math.random()}`;
    expect([1, 2, 3].map(() => allowRequest(key, 2, 60_000, 1_000))).toEqual([true, true, false]);
    expect(allowRequest(key, 2, 60_000, 62_000)).toBe(true);
  });
});

describe("notification preferences", () => {
  it("defaults every kind to on and keeps switched-off kinds off", () => {
    const prefs = notificationPrefsFromProfile({ budget_threshold: false });
    expect(prefs.budget_threshold).toBe(false);
    expect(prefs.bill_due).toBe(true);
    expect(notificationPrefsSchema.safeParse(prefs).success).toBe(true);
    expect(notificationPrefsSchema.safeParse({ ...prefs, admin: true }).success).toBe(false);
    expect(notificationPrefsSchema.safeParse({ ...prefs, bill_due: "yes" }).success).toBe(false);
  });
});
