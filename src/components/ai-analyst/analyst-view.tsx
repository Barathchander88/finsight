import { ShieldCheck } from "lucide-react";
import Link from "next/link";
import { PageHeader, Panel } from "@/components/shared/panel";
import { keepsHistory, RETENTION_LABELS } from "@/lib/ai/retention";
import { type AnalystStatus, STATUS_COPY } from "@/lib/ai/status";
import { appHref, type Workspace } from "@/lib/workspace/types";
import { AnalystChat, type ChatTurn } from "./analyst-chat";
import { HistoryControls } from "./history-controls";

export const ASK_TITLE = "Ask FinSight";
export const ASK_SUBTITLE =
  "Ask about your money in plain words. Answers come from fixed rules over your own records — nothing is sent anywhere.";

const READS = [
  "Your transactions, categories and accounts",
  "Budgets, bills, subscriptions and expected pay",
  "Goals, debts and investments",
  "Your profile's financial-year start and today's date",
];
const PROMISES = [
  "Worked out on FinSight's server, with no outside service",
  "Uses FinSight's own calculators, so figures match the other pages",
  "Never guesses: if a question isn't understood, it says so",
];

/** Footnotes only for the dormant AI option; the engine itself needs none. */
const FOOTNOTE: Partial<Record<AnalystStatus, true>> = { off: true, "needs-consent": true, "unsupported-provider": true, ready: true };

export function AnalystView({
  workspace: w,
  status,
  starters,
  turns,
  conversationId,
}: {
  workspace: Workspace;
  status: AnalystStatus;
  starters: readonly string[];
  turns: ChatTurn[];
  conversationId: string | null;
}) {
  const live = w.mode === "live";
  const saved = live && keepsHistory(w.ai.retention);

  return (
    <>
      <PageHeader title={ASK_TITLE} description={ASK_SUBTITLE} />

      <div className="grid gap-6 lg:grid-cols-[minmax(0,1fr)_18rem]">
        <Panel title="Conversation" description={saved ? RETENTION_LABELS[w.ai.retention] : "Not saved"}>
          <AnalystChat
            suggestions={starters}
            initialTurns={turns}
            initialConversationId={conversationId}
            preview={!live}
            currency={w.settings.currency}
            locale={w.settings.locale}
          />
        </Panel>

        <div className="grid content-start gap-6">
          <Panel title="How answers are made" description={live ? "From your own records" : "From the sample records"}>
            <p className="text-xs font-medium text-muted-foreground">Reads</p>
            <ul className="mt-1.5 space-y-2 text-sm">
              {READS.map((s) => (
                <li key={s} className="flex gap-2">
                  <ShieldCheck className="mt-0.5 size-4 shrink-0 text-income" aria-hidden />
                  <span>{s}</span>
                </li>
              ))}
            </ul>
            <ul className="mt-4 space-y-1 border-t border-rule pt-3 text-xs text-muted-foreground">
              {PROMISES.map((s) => (
                <li key={s}>· {s}</li>
              ))}
              <li>· Nothing leaves FinSight&apos;s server</li>
            </ul>
          </Panel>
          {saved && (
            <Panel title="Your history" description={RETENTION_LABELS[w.ai.retention]}>
              <HistoryControls />
            </Panel>
          )}
          {FOOTNOTE[status] && (
            <p className="px-1 text-xs text-muted-foreground">
              <span className="font-medium">Optional AI: {STATUS_COPY[status].title}.</span> {STATUS_COPY[status].body}{" "}
              <Link className="underline underline-offset-4" href={appHref(w.mode, "/settings#ai")}>
                Settings
              </Link>
            </p>
          )}
        </div>
      </div>
    </>
  );
}
