import { Target } from "lucide-react";
import { AddButton } from "@/components/dashboard/add-button";
import { PageHeader, Panel } from "@/components/shared/panel";
import { EmptyState } from "@/components/shared/empty-state";
import { Money } from "@/components/shared/money";
import { ProgressBar } from "@/components/shared/progress-bar";
import { Stat } from "@/components/shared/stat";
import { StatusBadge, type StatusTone } from "@/components/shared/status-badge";
import { type IsoDate, dateParts, formatDate, monthName } from "@/lib/finance/dates";
import { formatBasisPoints, formatRatio } from "@/lib/finance/ratio";
import { GOAL_CATEGORY_LABELS } from "@/lib/validation/setup";
import { type GoalCard, goalsView } from "@/lib/views/goals";
import { accountOptions } from "@/lib/workspace/prefs";
import type { Workspace } from "@/lib/workspace/types";
import { GoalActions } from "./goal-actions";

export function monthLabel(date: IsoDate): string {
  const p = dateParts(date);
  return `${monthName(p.month, "short")} ${p.year}`;
}

function statusOf(card: GoalCard): { tone: StatusTone; text: string } {
  const g = card.goal;
  if (g.status === "archived") return { tone: "muted", text: "Archived" };
  if (g.status === "paused") return { tone: "muted", text: "Paused" };
  if (card.progress.status === "achieved" || g.status === "achieved") return { tone: "positive", text: "Achieved" };
  if (card.progress.status === "overdue") return { tone: "negative", text: "Past target date" };
  if (card.onTrack === true) return { tone: "positive", text: "On track" };
  if (card.onTrack === false) return { tone: "warning", text: "Behind pace" };
  if (card.progress.status === "no-deadline") return { tone: "neutral", text: "No deadline" };
  return { tone: "info", text: "Not enough history" };
}

export function GoalsView({ workspace: w }: { workspace: Workspace }) {
  const { currency, locale } = w.settings;
  const v = goalsView(w);
  const accounts = accountOptions(w, { includeArchived: true });
  const all = v.active.length + v.achieved.length + v.paused.length + v.archived.length;

  return (
    <>
      <PageHeader
        title="Goals"
        description="Money set aside for what matters next. Progress moves only with the contributions you record."
        actions={<AddButton kind="goal" label="New goal" variant="default" />}
      />

      {all === 0 ? (
        <EmptyState icon={Target} title="Set your first goal" action={<AddButton kind="goal" label="New goal" variant="default" />}>
          An emergency fund is a good start: aim for six months of essential costs.
        </EmptyState>
      ) : (
        <div className="flex flex-col gap-6">
          <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
            <Stat
              label="Saved across goals"
              minor={v.savedMinor}
              currency={currency}
              locale={locale}
              tone="savings"
              slip={{
                title: "Saved across goals",
                formula: "Sum of each goal's saved amount",
                lines: [...v.active, ...v.paused, ...v.achieved].map((c, i) => ({
                  op: i === 0 ? "" : "+",
                  label: c.goal.name,
                  minor: c.goal.currentMinor,
                })),
                basis: [
                  "Active, paused and achieved goals. Archived goals are left out.",
                  "A goal's saved amount is its contributions minus withdrawals.",
                ],
              }}
            />
            <Stat
              label="Still to save"
              minor={v.remainingMinor}
              currency={currency}
              locale={locale}
              hint="Across active and paused goals"
            />
            <Stat
              label="Needed each month"
              minor={v.requiredMonthlyMinor}
              currency={currency}
              locale={locale}
              hint="To meet every deadline"
              slip={{
                title: "Needed each month",
                formula: "For each active goal with a deadline: amount left ÷ months left (this month included), rounded up",
                lines: v.active
                  .filter((c) => c.progress.status === "in-progress")
                  .map((c, i) => ({
                    op: i === 0 ? "" : "+",
                    label: `${c.goal.name} · ${c.progress.monthsLeft} months`,
                    minor: c.progress.requiredMonthlyMinor ?? 0,
                  })),
                basis: [
                  "Goals without a deadline or past their date are left out.",
                  "Rounded up to the paisa so following it never falls short.",
                ],
              }}
            />
            <Stat
              label="Added this month"
              minor={v.contributedThisMonthMinor}
              currency={currency}
              locale={locale}
              tone="savings"
              hint="Contributions minus withdrawals"
            />
          </div>

          {v.active.length > 0 && (
            <section aria-labelledby="active-goals" className="flex flex-col gap-3">
              <h2 id="active-goals" className="text-[15px] font-semibold">
                In progress
              </h2>
              <div className="grid gap-4 md:grid-cols-2">
                {v.active.map((c) => (
                  <GoalCardView key={c.goal.id} card={c} workspace={w} accounts={accounts} />
                ))}
              </div>
            </section>
          )}

          {v.achieved.length > 0 && (
            <Panel title="Achieved" description="Targets you've reached. Withdraw when you spend the money." bodyClassName="px-0 pb-1">
              <GoalRows cards={v.achieved} workspace={w} accounts={accounts} />
            </Panel>
          )}
          {(v.paused.length > 0 || v.archived.length > 0) && (
            <Panel title="Paused and archived" description="Left out of the monthly amount needed" bodyClassName="px-0 pb-1">
              <GoalRows cards={[...v.paused, ...v.archived]} workspace={w} accounts={accounts} />
            </Panel>
          )}
        </div>
      )}
    </>
  );
}

function GoalCardView({
  card,
  workspace: w,
  accounts,
}: {
  card: GoalCard;
  workspace: Workspace;
  accounts: ReturnType<typeof accountOptions>;
}) {
  const { currency, locale, dateFormat } = w.settings;
  const g = card.goal;
  const p = card.progress;
  const s = statusOf(card);
  const pct = formatRatio(p.progress, 0) ?? "—";

  return (
    <article className="flex flex-col gap-4 rounded-lg border bg-card p-5">
      <header className="flex items-start justify-between gap-3">
        <div className="min-w-0">
          <h3 className="truncate text-[15px] font-semibold">{g.name}</h3>
          <p className="text-xs text-muted-foreground">
            {GOAL_CATEGORY_LABELS[g.category]} · {g.priority} priority
            {g.targetDate ? ` · by ${formatDate(g.targetDate, dateFormat)}` : ""}
          </p>
        </div>
        <StatusBadge tone={s.tone}>{s.text}</StatusBadge>
      </header>

      <div>
        <div className="mb-2 flex items-baseline justify-between gap-2">
          <p className="text-xl">
            <Money minor={g.currentMinor} currency={currency} locale={locale} display trim tone="savings" />
            <span className="text-sm text-muted-foreground">
              {" "}
              of <Money minor={g.targetMinor} currency={currency} locale={locale} trim />
            </span>
          </p>
          <span className="figure text-sm font-semibold">{pct}</span>
        </div>
        <ProgressBar bp={p.progressBarBp} tone="savings" label={`${g.name}: ${pct} saved`} />
      </div>

      <dl className="grid grid-cols-2 gap-3 text-sm">
        <div>
          <dt className="text-xs text-muted-foreground">Left to save</dt>
          <dd className="font-medium">
            <Money minor={p.remainingMinor} currency={currency} locale={locale} trim />
          </dd>
        </div>
        <div>
          <dt className="text-xs text-muted-foreground">Needed a month</dt>
          <dd className="font-medium">
            {p.requiredMonthlyMinor !== null && p.status === "in-progress" ? (
              <>
                <Money minor={p.requiredMonthlyMinor} currency={currency} locale={locale} trim />
                <span className="text-xs text-muted-foreground"> × {p.monthsLeft}</span>
              </>
            ) : p.status === "overdue" ? (
              "Deadline passed"
            ) : (
              <span className="text-muted-foreground">Set a deadline</span>
            )}
          </dd>
        </div>
        <div>
          <dt className="text-xs text-muted-foreground">Your pace (last 3 months)</dt>
          <dd className="font-medium">
            {card.averageMonthlyMinor !== null ? (
              <>
                <Money minor={card.averageMonthlyMinor} currency={currency} locale={locale} trim />
                <span className="text-xs text-muted-foreground"> a month</span>
              </>
            ) : (
              <span className="text-muted-foreground">No contributions</span>
            )}
          </dd>
        </div>
        <div>
          <dt className="text-xs text-muted-foreground">At this pace</dt>
          <dd className="font-medium">
            {card.estimatedMonth ? (
              `Reached around ${monthLabel(card.estimatedMonth)}`
            ) : (
              <span className="text-muted-foreground">No estimate</span>
            )}
          </dd>
        </div>
      </dl>
      <p className="text-xs text-muted-foreground">
        Pace = contributions minus withdrawals from {formatDate(card.paceWindow.start, dateFormat)} to{" "}
        {formatDate(card.paceWindow.end, dateFormat)}, ÷ 3.
        {g.description ? ` ${g.description}` : ""}
      </p>

      <footer className="mt-auto flex items-center justify-between gap-2 border-t border-rule pt-3">
        <span className="text-xs text-muted-foreground">
          {card.contributions[0] ? `Last: ${formatDate(card.contributions[0].date, dateFormat)}` : "No contributions yet"}
        </span>
        <GoalActions goal={g} contributions={card.contributions} accounts={accounts} />
      </footer>
    </article>
  );
}

function GoalRows({
  cards,
  workspace: w,
  accounts,
}: {
  cards: GoalCard[];
  workspace: Workspace;
  accounts: ReturnType<typeof accountOptions>;
}) {
  const { currency, locale } = w.settings;
  return (
    <ul className="divide-y divide-rule border-t border-rule">
      {cards.map((c) => {
        const s = statusOf(c);
        const pct = c.progress.progress.available ? formatBasisPoints(Math.min(c.progress.progress.basisPoints, 99_999), 0) : "—";
        return (
          <li key={c.goal.id} className="flex items-center gap-3 px-5 py-3">
            <div className="min-w-0 flex-1">
              <p className="truncate text-sm font-semibold">{c.goal.name}</p>
              <p className="text-xs text-muted-foreground">
                <Money minor={c.goal.currentMinor} currency={currency} locale={locale} trim /> of{" "}
                <Money minor={c.goal.targetMinor} currency={currency} locale={locale} trim /> · {pct}
              </p>
            </div>
            <StatusBadge tone={s.tone}>{s.text}</StatusBadge>
            <GoalActions goal={c.goal} contributions={c.contributions} accounts={accounts} />
          </li>
        );
      })}
    </ul>
  );
}
