"use client";

import { ArrowLeft, Check, ChevronDown, Loader2, RotateCcw } from "lucide-react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useMemo, useRef, useState, useSyncExternalStore, useTransition } from "react";
import { toast } from "sonner";
import { saveTransactionAction } from "@/actions/transactions";
import { CategorySelect } from "@/components/forms/category-select";
import { AppBaseProvider, useAppHref } from "@/components/shared/use-app-href";
import { PREVIEW_NOT_SAVED } from "@/components/shared/use-server-action";
import { Button } from "@/components/ui/button";
import type { PaymentMethod } from "@/lib/data/rows";
import { formatMoney, toDecimalString } from "@/lib/finance/money";
import type { SpendSetup } from "@/lib/spend/setup";
import { payeeKey, type RepeatEntry, type SpendDirection, suggestCategory } from "@/lib/spend/suggest";
import { cn } from "@/lib/utils";
import { transactionFormSchema } from "@/lib/validation/ledger";

const LAST_ACCOUNT_KEY = "finsight:spend-last-account";
const LAST_ACCOUNT_EVENT = "finsight:spend-last-account-changed";

/** The account used last time on this device (localStorage), read without an effect. */
function readLastAccount(): string | null {
  try {
    return window.localStorage.getItem(LAST_ACCOUNT_KEY);
  } catch {
    return null;
  }
}

function subscribeLastAccount(onChange: () => void) {
  window.addEventListener("storage", onChange);
  window.addEventListener(LAST_ACCOUNT_EVENT, onChange);
  return () => {
    window.removeEventListener("storage", onChange);
    window.removeEventListener(LAST_ACCOUNT_EVENT, onChange);
  };
}

function rememberLastAccount(id: string) {
  try {
    window.localStorage.setItem(LAST_ACCOUNT_KEY, id);
  } catch {
    // Private mode or storage full: the order just isn't remembered.
  }
  window.dispatchEvent(new Event(LAST_ACCOUNT_EVENT));
}
const METHODS: ReadonlyArray<{ id: PaymentMethod; label: string }> = [
  { id: "upi", label: "UPI" },
  { id: "card", label: "Card" },
  { id: "cash", label: "Cash" },
  { id: "net_banking", label: "Net banking" },
  { id: "other", label: "Other" },
];

interface Draft {
  direction: SpendDirection;
  amount: string;
  accountId: string;
  title: string;
  categoryId: string;
  /** True once the user picked a category themselves: stop auto-picking. */
  categoryTouched: boolean;
  method: PaymentMethod | "";
  date: string;
  note: string;
}

export function SpendScreen({ setup, base }: { setup: SpendSetup; base: "" | "/preview" }) {
  return (
    <AppBaseProvider base={base}>
      <SpendView setup={setup} />
    </AppBaseProvider>
  );
}

function SpendView({ setup }: { setup: SpendSetup }) {
  const router = useRouter();
  const toHref = useAppHref();
  const amountRef = useRef<HTMLInputElement>(null);
  const [pending, startTransition] = useTransition();
  const [errors, setErrors] = useState<Record<string, string>>({});
  const [saved, setSaved] = useState<{ title: string; amountMinor: number; direction: SpendDirection } | null>(null);
  const [showMore, setShowMore] = useState(false);

  const blank = (direction: SpendDirection, accountId: string): Draft => ({
    direction,
    amount: "",
    accountId,
    title: "",
    categoryId: "",
    categoryTouched: false,
    method: "upi",
    date: setup.today,
    note: "",
  });
  // accountId "" in the draft means "not picked": the last-used account, else the first.
  const [draft, setDraft] = useState<Draft>(() => blank("expense", ""));
  const stored = useSyncExternalStore(subscribeLastAccount, readLastAccount, () => null);
  const lastAccount = stored && setup.accounts.some((a) => a.id === stored) ? stored : null;
  const accountId = draft.accountId || lastAccount || setup.accounts[0]?.id || "";

  const accounts = useMemo(() => {
    if (!lastAccount) return setup.accounts;
    return [...setup.accounts].sort((a, b) => (a.id === lastAccount ? -1 : b.id === lastAccount ? 1 : 0));
  }, [setup.accounts, lastAccount]);

  const payees = setup.payees[draft.direction];
  const payeeMap = useMemo(() => new Map(payees.map((p) => [payeeKey(p.title), p])), [payees]);
  const matches = useMemo(() => {
    const key = payeeKey(draft.title);
    const list = key ? payees.filter((p) => payeeKey(p.title).includes(key) && payeeKey(p.title) !== key) : payees;
    return list.slice(0, 6);
  }, [draft.title, payees]);

  const update = (patch: Partial<Draft>) => {
    setErrors({});
    setDraft((d) => {
      const next = { ...d, ...patch };
      if ((patch.title !== undefined || patch.direction !== undefined) && !next.categoryTouched) {
        const known = payeeMap.get(payeeKey(next.title));
        next.categoryId =
          known?.categoryId ??
          suggestCategory(next.title, next.direction, [], setup.categoryNames) ??
          (patch.direction ? "" : next.categoryId);
      }
      return next;
    });
  };

  const choosePayee = (title: string) => {
    const p = payeeMap.get(payeeKey(title));
    setErrors({});
    setDraft((d) => ({
      ...d,
      title,
      categoryId: d.categoryTouched ? d.categoryId : (p?.categoryId ?? d.categoryId),
      method: p?.paymentMethod && METHODS.some((m) => m.id === p.paymentMethod) ? p.paymentMethod : d.method,
    }));
  };

  const repeat = (r: RepeatEntry) => {
    setErrors({});
    setDraft({
      ...blank(r.direction, setup.accounts.some((a) => a.id === r.accountId) ? r.accountId : accountId),
      amount: toDecimalString(r.amountMinor, setup.currency),
      title: r.title,
      categoryId: r.categoryId ?? "",
      method: r.paymentMethod && METHODS.some((m) => m.id === r.paymentMethod) ? r.paymentMethod : "upi",
    });
  };

  const save = () => {
    const input = {
      type: draft.direction,
      title: draft.title.trim() || (draft.direction === "expense" ? "Spend" : "Money received"),
      amount: draft.amount,
      date: draft.date,
      accountId,
      categoryId: draft.categoryId,
      paymentMethod: draft.method,
      status: "posted" as const,
      notes: draft.note,
      tags: "",
      reference: "",
    };
    const parsed = transactionFormSchema.safeParse(input);
    const found: Record<string, string> = {};
    if (!parsed.success) for (const issue of parsed.error.issues) found[String(issue.path[0])] ??= issue.message;
    if (draft.date > setup.today) found.date = "Choose today or earlier";
    if (!accountId) found.accountId = "Add an account first";
    if (Object.keys(found).length) {
      setErrors(found);
      if (found.amount) amountRef.current?.focus();
      return;
    }
    if (setup.preview) {
      toast.info(PREVIEW_NOT_SAVED);
      return;
    }
    startTransition(async () => {
      const result = await saveTransactionAction(input);
      if (!result.ok) {
        setErrors(result.fieldErrors ?? {});
        toast.error(result.error);
        return;
      }
      rememberLastAccount(accountId);
      setSaved({ title: input.title, amountMinor: parsed.success ? parsed.data.amountMinor : 0, direction: draft.direction });
      router.refresh();
    });
  };

  if (saved) {
    return (
      <div className="flex flex-1 flex-col items-center justify-center gap-6 py-10 text-center">
        <span className="flex size-20 items-center justify-center rounded-full bg-income-soft text-income">
          <Check className="size-10" aria-hidden />
        </span>
        <div>
          <p className="tabular font-heading text-3xl font-semibold">
            {formatMoney(saved.amountMinor, setup.currency, { trimZeroFraction: true })}
          </p>
          <p className="mt-1 text-muted-foreground">
            {saved.direction === "expense" ? "Spent on" : "Received from"} {saved.title}. Saved.
          </p>
        </div>
        <div className="flex w-full max-w-xs flex-col gap-2">
          <Button
            size="lg"
            className="h-12 text-base"
            onClick={() => {
              setSaved(null);
              setDraft(blank(draft.direction, accountId));
              requestAnimationFrame(() => amountRef.current?.focus());
            }}
          >
            Add another
          </Button>
          <Button asChild size="lg" variant="ghost" className="h-12 text-base">
            <Link href={toHref("/overview")}>Done</Link>
          </Button>
        </div>
      </div>
    );
  }

  const noAccounts = setup.accounts.length === 0;

  return (
    <form
      noValidate
      onSubmit={(e) => {
        e.preventDefault();
        save();
      }}
      className="flex flex-1 flex-col gap-4"
    >
      <div className="flex items-center justify-between">
        <Link
          href={toHref("/overview")}
          className="-ml-2 flex items-center gap-1 rounded-lg px-2 py-1 text-sm text-muted-foreground hover:text-foreground"
        >
          <ArrowLeft className="size-4" aria-hidden /> Overview
        </Link>
        <div role="radiogroup" aria-label="Spent or received" className="flex rounded-full bg-muted p-1 text-sm font-medium">
          {(["expense", "income"] as const).map((d) => (
            <button
              key={d}
              type="button"
              role="radio"
              aria-checked={draft.direction === d}
              onClick={() => update({ direction: d, categoryTouched: false })}
              className={cn(
                "rounded-full px-4 py-1.5 transition-colors",
                draft.direction === d ? (d === "expense" ? "bg-expense text-white" : "bg-income text-white") : "text-muted-foreground",
              )}
            >
              {d === "expense" ? "Spent" : "Received"}
            </button>
          ))}
        </div>
      </div>

      <label className="block text-center">
        <span className="sr-only">Amount</span>
        <span className="flex items-baseline justify-center gap-1">
          <span className="text-3xl font-semibold text-muted-foreground" aria-hidden>
            ₹
          </span>
          <input
            ref={amountRef}
            autoFocus
            inputMode="decimal"
            enterKeyHint="next"
            autoComplete="off"
            placeholder="0"
            value={draft.amount}
            onChange={(e) => update({ amount: e.target.value.replace(/[^\d.,]/g, "") })}
            aria-invalid={errors.amount ? true : undefined}
            aria-describedby={errors.amount ? "amount-error" : undefined}
            className="tabular w-full max-w-[16rem] bg-transparent text-center font-heading text-5xl font-semibold outline-none placeholder:text-muted-foreground/50"
          />
        </span>
        {errors.amount && (
          <span id="amount-error" className="mt-1 block text-sm text-destructive">
            {errors.amount}
          </span>
        )}
      </label>

      <fieldset>
        <legend className="mb-1.5 text-[13px] font-medium">{draft.direction === "expense" ? "Paid from" : "Received in"}</legend>
        {noAccounts ? (
          <p className="text-sm text-muted-foreground">
            Add a bank account, card or cash wallet first in{" "}
            <Link className="underline" href={toHref("/accounts")}>
              Accounts
            </Link>
            .
          </p>
        ) : (
          <div className="-mx-1 flex gap-2 overflow-x-auto px-1 pb-1">
            {accounts.map((a) => (
              <Chip key={a.id} active={accountId === a.id} onClick={() => update({ accountId: a.id })}>
                {a.name}
              </Chip>
            ))}
          </div>
        )}
        {errors.accountId && <p className="mt-1 text-sm text-destructive">{errors.accountId}</p>}
      </fieldset>

      <div>
        <label htmlFor="spend-title" className="mb-1.5 block text-[13px] font-medium">
          {draft.direction === "expense" ? "Paid to" : "From"}
        </label>
        <input
          id="spend-title"
          value={draft.title}
          onChange={(e) => update({ title: e.target.value })}
          placeholder={draft.direction === "expense" ? "e.g. Swiggy, Auto, Big Bazaar" : "e.g. Salary, Ravi"}
          autoComplete="off"
          enterKeyHint="done"
          maxLength={140}
          className="h-11 w-full rounded-xl border bg-card px-3 text-base outline-none focus-visible:ring-2 focus-visible:ring-ring"
        />
        {errors.title && <p className="mt-1 text-sm text-destructive">{errors.title}</p>}
        {matches.length > 0 && (
          <div className="-mx-1 mt-2 flex gap-2 overflow-x-auto px-1 pb-1" aria-label="Recent payees">
            {matches.map((p) => (
              <Chip key={p.title} small onClick={() => choosePayee(p.title)}>
                {p.title}
              </Chip>
            ))}
          </div>
        )}
      </div>

      <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
        <CategorySelect
          label="Category"
          value={draft.categoryId || undefined}
          onValueChange={(v) => {
            setErrors({});
            setDraft((d) => ({ ...d, categoryId: v === "none" ? "" : v, categoryTouched: true }));
          }}
          groups={setup.categories[draft.direction]}
          error={errors.categoryId}
        />
        <fieldset>
          <legend className="mb-1.5 text-[13px] font-medium">How</legend>
          <div className="flex flex-wrap gap-1.5">
            {METHODS.map((m) => (
              <Chip key={m.id} small active={draft.method === m.id} onClick={() => update({ method: m.id })}>
                {m.label}
              </Chip>
            ))}
          </div>
        </fieldset>
      </div>

      <button
        type="button"
        onClick={() => setShowMore((v) => !v)}
        aria-expanded={showMore}
        className="flex w-fit items-center gap-1 text-[13px] font-medium text-muted-foreground"
      >
        {draft.date === setup.today ? "Today" : draft.date}
        {draft.note ? " · note added" : ""} · change date or add a note
        <ChevronDown className={cn("size-4 transition-transform", showMore && "rotate-180")} aria-hidden />
      </button>
      {showMore && (
        <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
          <label className="text-[13px] font-medium">
            Date
            <input
              type="date"
              value={draft.date}
              max={setup.today}
              onChange={(e) => update({ date: e.target.value })}
              className="mt-1.5 h-11 w-full rounded-xl border bg-card px-3 text-base"
            />
            {errors.date && <span className="mt-1 block text-sm font-normal text-destructive">{errors.date}</span>}
          </label>
          <label className="text-[13px] font-medium">
            Note <span className="font-normal text-muted-foreground">(optional)</span>
            <input
              value={draft.note}
              onChange={(e) => update({ note: e.target.value })}
              maxLength={2000}
              className="mt-1.5 h-11 w-full rounded-xl border bg-card px-3 text-base"
            />
          </label>
        </div>
      )}

      {setup.repeat.length > 0 && (
        <div>
          <p className="mb-1.5 flex items-center gap-1 text-[13px] font-medium text-muted-foreground">
            <RotateCcw className="size-3.5" aria-hidden /> Repeat a recent one
          </p>
          <div className="-mx-1 flex gap-2 overflow-x-auto px-1 pb-1">
            {setup.repeat.map((r) => (
              <Chip key={`${r.direction}${r.title}${r.amountMinor}`} small onClick={() => repeat(r)}>
                {r.title} · {formatMoney(r.amountMinor, setup.currency, { trimZeroFraction: true })}
              </Chip>
            ))}
          </div>
        </div>
      )}

      <div className="sticky bottom-0 mt-auto bg-background pt-2 pb-[max(0.75rem,env(safe-area-inset-bottom))]">
        <Button type="submit" size="lg" disabled={pending || noAccounts} className="h-14 w-full text-lg">
          {pending ? <Loader2 className="size-5 animate-spin" aria-hidden /> : null}
          {draft.direction === "expense" ? "Save spend" : "Save money received"}
        </Button>
      </div>
    </form>
  );
}

function Chip({
  children,
  active = false,
  small = false,
  onClick,
}: {
  children: React.ReactNode;
  active?: boolean;
  small?: boolean;
  onClick: () => void;
}) {
  return (
    <button
      type="button"
      onClick={onClick}
      aria-pressed={active}
      className={cn(
        "shrink-0 rounded-full border whitespace-nowrap transition-colors",
        small ? "h-8 px-3 text-[13px]" : "h-10 px-4 text-sm font-medium",
        active ? "border-primary bg-primary text-primary-foreground" : "bg-card hover:bg-muted",
      )}
    >
      {children}
    </button>
  );
}
