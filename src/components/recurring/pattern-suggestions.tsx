"use client";

import { ArrowDownLeft, ArrowUpRight, Plus, Upload, X } from "lucide-react";
import Link from "next/link";
import { useMemo, useState, useSyncExternalStore } from "react";
import { toast } from "sonner";
import { createCommitmentAction, createIncomeSourceAction } from "@/actions/setup";
import { CalcSlipPopover } from "@/components/shared/calc-slip";
import { Money } from "@/components/shared/money";
import { StatusBadge } from "@/components/shared/status-badge";
import { useAppHref } from "@/components/shared/use-app-href";
import { useServerAction } from "@/components/shared/use-server-action";
import { Button } from "@/components/ui/button";
import { formatDate } from "@/lib/finance/dates";
import { toDecimalString } from "@/lib/finance/money";
import { CADENCES, type RecurringSuggestion } from "@/lib/insights/recurring-patterns";
import { cn } from "@/lib/utils";
import { COMMITMENT_KIND_LABELS, commitmentFormSchema, INCOME_TYPE_LABELS, incomeFormSchema } from "@/lib/validation/setup";
import type { DateFormatPreference } from "@/lib/finance/dates";

export const DISMISSED_KEY = "finsight:dismissed-patterns";
const CHANGE_EVENT = "finsight:dismissed-patterns-changed";

function readDismissed(): string {
  try {
    return window.localStorage.getItem(DISMISSED_KEY) ?? "{}";
  } catch {
    return "{}";
  }
}

function subscribe(onChange: () => void) {
  window.addEventListener("storage", onChange);
  window.addEventListener(CHANGE_EVENT, onChange);
  return () => {
    window.removeEventListener("storage", onChange);
    window.removeEventListener(CHANGE_EVENT, onChange);
  };
}

/** Dismissed suggestion ids per user, kept in this browser only. */
export function parseDismissed(raw: string, userKey: string): Set<string> {
  try {
    const all = JSON.parse(raw) as Record<string, unknown>;
    const mine = all[userKey];
    return new Set(Array.isArray(mine) ? mine.filter((v): v is string => typeof v === "string") : []);
  } catch {
    return new Set();
  }
}

function saveDismissed(userKey: string, id: string) {
  try {
    const all = JSON.parse(readDismissed()) as Record<string, string[]>;
    const mine = new Set(Array.isArray(all[userKey]) ? all[userKey] : []);
    mine.add(id);
    all[userKey] = [...mine].slice(-200);
    window.localStorage.setItem(DISMISSED_KEY, JSON.stringify(all));
  } catch {
    // Storage full or blocked: the suggestion simply stays visible.
  }
  window.dispatchEvent(new Event(CHANGE_EVENT));
}

/** The form values each existing action expects, so the server validates exactly what a person would type. */
export function suggestionPayload(s: RecurringSuggestion, currency: string) {
  const amount = toDecimalString(s.amountMinor, currency);
  if (s.direction === "out") {
    return {
      kind: "commitment" as const,
      values: {
        title: s.title.slice(0, 80),
        kind: s.kind ?? "other",
        amount,
        frequency: s.frequency,
        nextDueDate: s.nextDueDate,
        endDate: "",
        intervalUnit: "month" as const,
        intervalCount: "1",
      },
    };
  }
  const longCycle = s.frequency === "quarterly" || s.frequency === "annually";
  return {
    kind: "income" as const,
    values: {
      name: s.title.slice(0, 80),
      incomeType: s.incomeType ?? "other",
      netAmount: amount,
      grossAmount: "",
      deductions: "",
      frequency: longCycle ? ("custom" as const) : s.frequency === "weekly" ? ("weekly" as const) : ("monthly" as const),
      nextExpectedDate: s.nextDueDate,
      intervalUnit: "month" as const,
      intervalCount: s.frequency === "annually" ? "12" : "3",
      defaultAccountId: s.accountId ?? "",
    },
  };
}

function SuggestionRow({
  s,
  currency,
  locale,
  dateFormat,
  onDismiss,
}: {
  s: RecurringSuggestion;
  currency: string;
  locale: string;
  dateFormat: DateFormatPreference;
  onDismiss: () => void;
}) {
  const [added, setAdded] = useState(false);
  const commitment = useServerAction(createCommitmentAction, { onSuccess: () => setAdded(true) });
  const income = useServerAction(createIncomeSourceAction, { onSuccess: () => setAdded(true) });
  const pending = commitment.pending || income.pending;
  const kindLabel =
    s.direction === "out"
      ? s.kind === "other" || !s.kind
        ? "Custom"
        : COMMITMENT_KIND_LABELS[s.kind]
      : INCOME_TYPE_LABELS[s.incomeType ?? "other"];

  const add = () => {
    const payload = suggestionPayload(s, currency);
    // The same schema the server applies, checked here first.
    if (payload.kind === "commitment") {
      const check = commitmentFormSchema.safeParse(payload.values);
      if (!check.success) return void toast.error(check.error.issues[0]?.message ?? "This suggestion can't be added as it is.");
      void commitment.run(payload.values);
    } else {
      const check = incomeFormSchema.safeParse(payload.values);
      if (!check.success) return void toast.error(check.error.issues[0]?.message ?? "This suggestion can't be added as it is.");
      void income.run(payload.values);
    }
  };

  return (
    <li className={cn("flex flex-wrap items-center gap-3 px-5 py-3", added && "opacity-60")}>
      <span
        className={cn(
          "flex size-8 shrink-0 items-center justify-center rounded-full",
          s.direction === "in" ? "bg-income-soft text-income" : "bg-expense-soft text-expense",
        )}
        aria-hidden
      >
        {s.direction === "in" ? <ArrowDownLeft className="size-4" /> : <ArrowUpRight className="size-4" />}
      </span>
      <div className="min-w-0 flex-1">
        <p className="truncate text-sm font-semibold">{s.title}</p>
        <p className="truncate text-xs text-muted-foreground">
          {kindLabel} · {CADENCES[s.frequency].label} · seen {s.occurrences} times, last {formatDate(s.lastDate, dateFormat)} · next about{" "}
          {formatDate(s.nextDueDate, dateFormat)}
        </p>
      </div>
      <StatusBadge tone={s.confidence === "high" ? "positive" : "info"} className="hidden sm:inline-flex">
        {s.confidence === "high" ? "Very regular" : "Fairly regular"}
      </StatusBadge>
      <Money minor={s.amountMinor} currency={currency} locale={locale} trim className="w-20 text-right text-sm font-semibold" />
      <CalcSlipPopover slip={s.slip} currency={currency} locale={locale} label={`How ${s.title} was found`} />
      <div className="flex gap-1.5">
        <Button size="sm" onClick={add} disabled={pending || added} aria-label={`Add ${s.title}`}>
          <Plus className="size-3.5" aria-hidden />
          {added ? "Added" : "Add"}
        </Button>
        <Button size="sm" variant="ghost" onClick={onDismiss} disabled={pending} aria-label={`Dismiss ${s.title}`}>
          <X className="size-3.5" aria-hidden />
          <span className="sr-only sm:not-sr-only">Dismiss</span>
        </Button>
      </div>
    </li>
  );
}

/**
 * Repeating payments found in the user's transactions. "Add" saves one as a
 * commitment (money out) or an income source (money in) through the same
 * actions as the forms; "Dismiss" hides it in this browser.
 */
export function PatternSuggestions({
  suggestions,
  hasHistory,
  userKey,
  currency,
  locale,
  dateFormat,
}: {
  suggestions: RecurringSuggestion[];
  hasHistory: boolean;
  userKey: string;
  currency: string;
  locale: string;
  dateFormat: DateFormatPreference;
}) {
  const href = useAppHref();
  const raw = useSyncExternalStore(subscribe, readDismissed, () => "{}");
  const dismissed = useMemo(() => parseDismissed(raw, userKey), [raw, userKey]);
  const visible = suggestions.filter((s) => !dismissed.has(s.id));

  if (visible.length === 0) {
    return (
      <div className="flex flex-wrap items-center gap-3 px-5 pb-4 text-sm text-muted-foreground">
        <p className="min-w-0 flex-1">
          {hasHistory && suggestions.length > 0
            ? "You've gone through every repeating payment we found."
            : hasHistory
              ? "Nothing repeating that isn't already listed here. Import more months of statements to find more."
              : "Import a bank statement and FinSight will look for salary, rent, EMIs and subscriptions."}
        </p>
        <Button asChild size="sm" variant="outline">
          <Link href={href("/transactions/import")}>
            <Upload className="size-3.5" aria-hidden />
            Import a statement
          </Link>
        </Button>
      </div>
    );
  }

  return (
    <ul className="divide-y divide-rule border-t border-rule">
      {visible.map((s) => (
        <SuggestionRow
          key={s.id}
          s={s}
          currency={currency}
          locale={locale}
          dateFormat={dateFormat}
          onDismiss={() => saveDismissed(userKey, s.id)}
        />
      ))}
    </ul>
  );
}
