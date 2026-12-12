"use client";

import { ArrowUpRight, Calculator, Loader2, SendHorizontal, Sparkles } from "lucide-react";
import Link from "next/link";
import { useEffect, useRef, useState, useTransition } from "react";
import { askAnalystAction, askPreviewAction } from "@/actions/ai";
import { TrendChart } from "@/components/charts/trend-chart";
import { useAppHref } from "@/components/shared/use-app-href";
import { Button } from "@/components/ui/button";
import { Textarea } from "@/components/ui/textarea";
import { type AnalystAnswer, MAX_QUESTION_LENGTH, questionSchema, SOURCE_LABELS } from "@/lib/ai/schema";
import type { AssistantContext } from "@/lib/assistant/schema";
import { cn } from "@/lib/utils";

export interface ChatTurn {
  id: string;
  question: string;
  answer: AnalystAnswer | null;
  error?: string;
}

/**
 * The Ask FinSight conversation. Questions go to a server action, which answers
 * them with FinSight's fixed rules over the user's records (or, in the preview,
 * over the sample records). Each answer carries a small context that is sent
 * back with the next question, so "and last month?" follows on.
 */
export function AnalystChat({
  suggestions,
  initialTurns,
  initialConversationId,
  preview,
  currency,
  locale,
}: {
  suggestions: readonly string[];
  initialTurns: ChatTurn[];
  initialConversationId: string | null;
  preview: boolean;
  currency: string;
  locale: string;
}) {
  const [turns, setTurns] = useState<ChatTurn[]>(initialTurns);
  const [conversationId, setConversationId] = useState(initialConversationId);
  const [context, setContext] = useState<AssistantContext | null>(null);
  const [draft, setDraft] = useState("");
  const [inputError, setInputError] = useState<string | null>(null);
  const [pending, startTransition] = useTransition();
  const endRef = useRef<HTMLDivElement>(null);
  const nextId = useRef(0);

  useEffect(() => {
    endRef.current?.scrollIntoView({ behavior: "smooth", block: "end" });
  }, [turns.length]);

  const ask = (raw: string) => {
    const parsed = questionSchema.safeParse(raw);
    if (!parsed.success) {
      setInputError(parsed.error.issues[0]?.message ?? "Type a question");
      return;
    }
    setInputError(null);
    const question = parsed.data;
    const id = `local-${++nextId.current}`;
    setDraft("");

    setTurns((t) => [...t, { id, question, answer: null }]);
    startTransition(async () => {
      const result = preview ? await askPreviewAction(question, context) : await askAnalystAction(question, conversationId, context);
      setTurns((t) =>
        t.map((turn) =>
          turn.id !== id
            ? turn
            : result.ok && result.data
              ? { ...turn, answer: result.data.answer }
              : { ...turn, error: result.ok ? "No answer came back." : result.error },
        ),
      );
      if (result.ok && result.data) {
        // A question that wasn't understood keeps the earlier thread going.
        if (result.data.answer.context) setContext(result.data.answer.context);
        if (result.data.conversationId) setConversationId(result.data.conversationId);
      }
    });
  };

  return (
    <div className="flex min-h-[28rem] flex-col">
      <div className="flex-1 space-y-5" aria-live="polite">
        {turns.length === 0 && (
          <div className="rounded-lg border border-dashed p-5">
            <p className="text-sm font-medium">Ask about your own money</p>
            <p className="mt-1 text-sm text-muted-foreground">
              Try one of these, built from your records, or type your own question below. Typos, short forms and words like “evlo” or
              “kitna” are fine.
            </p>
            <div className="mt-4 flex flex-wrap gap-2">
              {suggestions.map((s) => (
                <Button
                  key={s}
                  type="button"
                  variant="outline"
                  size="sm"
                  className="h-auto min-h-11 max-w-full py-1.5 text-left whitespace-normal sm:min-h-8"
                  onClick={() => ask(s)}
                  disabled={pending}
                >
                  {s}
                </Button>
              ))}
            </div>
          </div>
        )}
        {turns.map((turn) => (
          <div key={turn.id} className="space-y-2">
            <p className="ml-auto w-fit max-w-[85%] rounded-2xl rounded-br-md bg-primary px-4 py-2 text-sm text-primary-foreground">
              {turn.question}
            </p>
            {turn.answer ? (
              <AnswerCard answer={turn.answer} onFollowUp={ask} disabled={pending} currency={currency} locale={locale} />
            ) : turn.error ? (
              <p
                role="alert"
                className="max-w-[90%] rounded-2xl rounded-bl-md border border-destructive/30 bg-destructive/5 px-4 py-3 text-sm text-destructive"
              >
                {turn.error}
              </p>
            ) : (
              <p className="flex items-center gap-2 text-sm text-muted-foreground">
                <Loader2 className="size-4 animate-spin" aria-hidden /> Working it out from your records…
              </p>
            )}
          </div>
        ))}
        <div ref={endRef} />
      </div>

      <form
        className="sticky bottom-0 mt-6 border-t bg-card pt-4"
        onSubmit={(e) => {
          e.preventDefault();
          ask(draft);
        }}
      >
        <label htmlFor="analyst-question" className="sr-only">
          Your question
        </label>
        <div className="flex items-end gap-2">
          <Textarea
            id="analyst-question"
            value={draft}
            onChange={(e) => setDraft(e.target.value)}
            onKeyDown={(e) => {
              if (e.key === "Enter" && !e.shiftKey) {
                e.preventDefault();
                ask(draft);
              }
            }}
            maxLength={MAX_QUESTION_LENGTH}
            rows={2}
            placeholder="e.g. How much did I spend on food last month?"
            aria-invalid={inputError ? true : undefined}
            aria-describedby={inputError ? "analyst-question-error" : undefined}
            className="min-h-11 resize-none"
          />
          <Button type="submit" size="icon" disabled={pending} aria-label="Ask">
            {pending ? <Loader2 className="animate-spin" aria-hidden /> : <SendHorizontal aria-hidden />}
          </Button>
        </div>
        {inputError && (
          <p id="analyst-question-error" role="alert" className="mt-1.5 text-xs text-destructive">
            {inputError}
          </p>
        )}
      </form>
    </div>
  );
}

function AnswerCard({
  answer,
  onFollowUp,
  disabled,
  currency,
  locale,
}: {
  answer: AnalystAnswer;
  onFollowUp: (q: string) => void;
  disabled: boolean;
  currency: string;
  locale: string;
}) {
  const href = useAppHref();
  const ai = answer.source === "ai";
  const Icon = ai ? Sparkles : Calculator;
  const table = answer.table;
  const chart = answer.chart;
  return (
    <article className="max-w-[92%] rounded-2xl rounded-bl-md border bg-card px-4 py-3">
      <p
        className={cn(
          "mb-2 inline-flex items-center gap-1.5 rounded-full px-2 py-0.5 text-[11px] font-medium",
          ai ? "bg-invest-soft text-invest" : "bg-muted text-muted-foreground",
        )}
      >
        <Icon className="size-3" aria-hidden />
        {SOURCE_LABELS[answer.source]}
      </p>
      <p className="text-sm leading-relaxed">{answer.answer}</p>

      {table && table.rows.length > 0 ? (
        <div className="mt-3 overflow-x-auto border-t border-rule pt-3">
          <table className="w-full text-xs">
            <thead>
              <tr className="text-muted-foreground">
                {table.columns.map((col, i) => (
                  <th key={col} scope="col" className={cn("pb-1.5 font-medium", table.numeric.includes(i) ? "text-right" : "text-left")}>
                    {col}
                  </th>
                ))}
              </tr>
            </thead>
            <tbody>
              {table.rows.map((row, r) => (
                <tr key={r} className="border-t border-rule/60">
                  {row.map((cell, i) => (
                    <td
                      key={i}
                      className={cn(
                        "py-1.5 pr-3 last:pr-0",
                        table.numeric.includes(i) ? "figure text-right whitespace-nowrap" : "text-left",
                      )}
                    >
                      {cell}
                    </td>
                  ))}
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      ) : (
        answer.figuresUsed.length > 0 && (
          <dl className="mt-3 grid gap-x-4 gap-y-1 border-t border-rule pt-3 text-xs sm:grid-cols-2">
            {answer.figuresUsed.map((f, i) => (
              <div key={`${f.label}-${i}`} className="flex justify-between gap-3">
                <dt className="truncate text-muted-foreground">{f.label}</dt>
                <dd className="figure font-medium whitespace-nowrap">{f.value}</dd>
              </div>
            ))}
          </dl>
        )
      )}

      {chart && (
        <div className="mt-3 border-t border-rule pt-3">
          <TrendChart
            kind="bars"
            title={chart.title}
            summary={chart.summary}
            data={chart.points.map((p) => ({ label: p.label, value: p.minor }))}
            xKey="label"
            series={[{ key: "value", label: chart.seriesLabel, color: 0 }]}
            currency={currency}
            locale={locale}
            height={180}
          />
        </div>
      )}

      {answer.caveats.length > 0 && (
        <ul className="mt-3 space-y-1 text-xs text-muted-foreground">
          {answer.caveats.map((c) => (
            <li key={c}>· {c}</li>
          ))}
        </ul>
      )}

      {answer.slip && answer.slip.length > 0 && (
        <details className="mt-3 rounded-lg bg-muted/40 px-3 py-2 text-xs">
          <summary className="cursor-pointer font-medium text-muted-foreground">How this was worked out</summary>
          <ol className="mt-2 list-decimal space-y-1 pl-4 text-muted-foreground">
            {answer.slip.map((line) => (
              <li key={line}>{line}</li>
            ))}
          </ol>
        </details>
      )}

      {answer.link && (
        <Link
          href={href(answer.link.href)}
          className="mt-3 inline-flex items-center gap-1 text-xs font-medium text-primary underline-offset-4 hover:underline"
        >
          {answer.link.label}
          <ArrowUpRight className="size-3" aria-hidden />
        </Link>
      )}

      {answer.followUps.length > 0 && (
        <div className="mt-3 flex flex-wrap gap-1.5">
          {answer.followUps.map((q) => (
            <Button
              key={q}
              type="button"
              size="sm"
              variant="ghost"
              className="h-auto bg-muted/60 px-2.5 py-1 text-xs whitespace-normal"
              onClick={() => onFollowUp(q)}
              disabled={disabled}
            >
              {q}
            </Button>
          ))}
        </div>
      )}
    </article>
  );
}
