"use client";

import { zodResolver } from "@hookform/resolvers/zod";
import { Archive, ArchiveRestore, History, Minus, MoreHorizontal, Pause, Pencil, Play, Plus, Trash2 } from "lucide-react";
import { useState } from "react";
import { Controller, useForm } from "react-hook-form";
import { addContributionAction, deleteContributionAction, deleteGoalWithHistoryAction, setGoalStatusAction } from "@/actions/goals";
import { FormError, MoneyField, Segmented, SelectField, SubmitButton, TextField } from "@/components/forms/form-kit";
import { GoalForm } from "@/components/forms/goal-form";
import type { AccountOption } from "@/components/forms/picker-types";
import { useActionForm } from "@/components/forms/use-action-form";
import { useAppPrefs } from "@/components/layout/app-prefs";
import { Money } from "@/components/shared/money";
import { useServerAction } from "@/components/shared/use-server-action";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";
import type { Goal, GoalContribution } from "@/lib/data/rows";
import { formatDate } from "@/lib/finance/dates";
import { toDecimalString } from "@/lib/finance/money";
import { type ContributionFormInput, contributionFormSchema } from "@/lib/validation/goals";
import { ConfirmAction } from "@/components/shared/confirm-action";

type Open = "add" | "withdraw" | "edit" | "history" | "delete" | null;

/** Add or withdraw money, edit, pause, archive or delete one goal. */
export function GoalActions({
  goal,
  contributions,
  accounts,
}: {
  goal: Goal;
  contributions: GoalContribution[];
  accounts: AccountOption[];
}) {
  const [open, setOpen] = useState<Open>(null);
  const status = useServerAction(setGoalStatusAction);
  const remove = useServerAction(deleteGoalWithHistoryAction);
  const close = () => setOpen(null);
  const archived = goal.status === "archived";
  const paused = goal.status === "paused";

  return (
    <>
      <div className="flex items-center gap-1.5">
        {!archived && (
          <Button size="sm" variant="outline" onClick={() => setOpen("add")}>
            <Plus aria-hidden />
            Add money
          </Button>
        )}
        <DropdownMenu>
          <DropdownMenuTrigger asChild>
            <Button size="icon-sm" variant="ghost" aria-label={`More actions for ${goal.name}`}>
              <MoreHorizontal aria-hidden />
            </Button>
          </DropdownMenuTrigger>
          <DropdownMenuContent align="end">
            {!archived && goal.currentMinor > 0 && (
              <DropdownMenuItem onSelect={() => setOpen("withdraw")}>
                <Minus aria-hidden />
                Withdraw
              </DropdownMenuItem>
            )}
            <DropdownMenuItem onSelect={() => setOpen("history")}>
              <History aria-hidden />
              History ({contributions.length})
            </DropdownMenuItem>
            <DropdownMenuItem onSelect={() => setOpen("edit")}>
              <Pencil aria-hidden />
              Edit goal
            </DropdownMenuItem>
            <DropdownMenuSeparator />
            {!archived && (
              <DropdownMenuItem onSelect={() => void status.run(goal.id, paused ? "active" : "paused")} disabled={status.pending}>
                {paused ? <Play aria-hidden /> : <Pause aria-hidden />}
                {paused ? "Resume" : "Pause"}
              </DropdownMenuItem>
            )}
            <DropdownMenuItem onSelect={() => void status.run(goal.id, archived ? "active" : "archived")} disabled={status.pending}>
              {archived ? <ArchiveRestore aria-hidden /> : <Archive aria-hidden />}
              {archived ? "Restore" : "Archive"}
            </DropdownMenuItem>
            <DropdownMenuItem variant="destructive" onSelect={() => setOpen("delete")}>
              <Trash2 aria-hidden />
              Delete
            </DropdownMenuItem>
          </DropdownMenuContent>
        </DropdownMenu>
      </div>

      <Dialog open={open !== null && open !== "delete"} onOpenChange={(o) => !o && close()}>
        <DialogContent className="max-h-[90dvh] overflow-y-auto sm:max-w-xl">
          <DialogHeader>
            <DialogTitle className="font-heading text-xl">
              {open === "edit"
                ? `Edit ${goal.name}`
                : open === "history"
                  ? `${goal.name}: history`
                  : open === "withdraw"
                    ? `Withdraw from ${goal.name}`
                    : `Add to ${goal.name}`}
            </DialogTitle>
            <DialogDescription>
              {open === "edit"
                ? "Change the target, date or priority. The saved amount moves only with contributions and withdrawals."
                : open === "history"
                  ? "Every contribution and withdrawal, newest first. Removing one changes the saved amount."
                  : "This records money set aside for the goal. Move the money itself with a transfer if it changes accounts."}
            </DialogDescription>
          </DialogHeader>
          <div className="pt-2">
            {(open === "add" || open === "withdraw") && <ContributionForm goal={goal} accounts={accounts} kind={open} onSaved={close} />}
            {open === "edit" && (
              <GoalForm
                onSaved={close}
                initial={{
                  id: goal.id,
                  savedMinor: goal.currentMinor,
                  values: {
                    name: goal.name,
                    category: goal.category,
                    target: toDecimalString(goal.targetMinor),
                    saved: "",
                    targetDate: goal.targetDate ?? "",
                    priority: goal.priority,
                  },
                }}
              />
            )}
            {open === "history" && <ContributionHistory contributions={contributions} accounts={accounts} />}
          </div>
        </DialogContent>
      </Dialog>

      <ConfirmAction
        open={open === "delete"}
        onOpenChange={(o) => !o && close()}
        title={`Delete ${goal.name}?`}
        confirmLabel="Delete goal"
        onConfirm={() => void remove.run(goal.id)}
      >
        The goal and its {contributions.length} contribution {contributions.length === 1 ? "entry" : "entries"} are removed for good. Your
        accounts and transactions don&apos;t change. Archive it instead to keep the history.
      </ConfirmAction>
    </>
  );
}

function ContributionForm({
  goal,
  accounts,
  kind,
  onSaved,
}: {
  goal: Goal;
  accounts: AccountOption[];
  kind: "add" | "withdraw";
  onSaved: () => void;
}) {
  const prefs = useAppPrefs();
  const form = useForm<ContributionFormInput>({
    resolver: zodResolver(contributionFormSchema, undefined, { raw: true }),
    defaultValues: { goalId: goal.id, kind, amount: "", date: prefs.today, accountId: "none", notes: "" },
  });
  const { submit, pending, formError } = useActionForm(form, addContributionAction, { onSuccess: onSaved });
  const errors = form.formState.errors;
  const assets = accounts.filter((a) => a.nature === "asset" && a.isActive);

  return (
    <form onSubmit={submit} noValidate className="grid gap-4 sm:grid-cols-2">
      <Controller
        control={form.control}
        name="kind"
        render={({ field }) => (
          <Segmented
            label="Type"
            value={field.value}
            onChange={field.onChange}
            options={[
              { value: "add", label: "Add money" },
              { value: "withdraw", label: "Withdraw" },
            ]}
            className="sm:col-span-2"
          />
        )}
      />
      <MoneyField
        label="Amount"
        hint={
          <>
            Saved so far: <Money minor={goal.currentMinor} currency={prefs.currency} locale={prefs.locale} trim />
          </>
        }
        error={errors.amount?.message}
        {...form.register("amount")}
      />
      <TextField label="Date" type="date" max={prefs.today} error={errors.date?.message} {...form.register("date")} />
      <Controller
        control={form.control}
        name="accountId"
        render={({ field }) => (
          <SelectField
            label="Kept in"
            optional
            value={field.value ?? "none"}
            onValueChange={field.onChange}
            options={[{ value: "none", label: "Not linked to an account" }, ...assets.map((a) => ({ value: a.id, label: a.name }))]}
            error={errors.accountId?.message}
          />
        )}
      />
      <TextField label="Note" optional placeholder="e.g. Diwali bonus" error={errors.notes?.message} {...form.register("notes")} />
      <div className="flex flex-col gap-3 sm:col-span-2">
        <FormError message={formError} />
        <SubmitButton pending={pending} className="self-start">
          Record
        </SubmitButton>
      </div>
    </form>
  );
}

function ContributionHistory({ contributions, accounts }: { contributions: GoalContribution[]; accounts: AccountOption[] }) {
  const prefs = useAppPrefs();
  const remove = useServerAction(deleteContributionAction);
  const names = new Map(accounts.map((a) => [a.id, a.name]));
  if (contributions.length === 0) return <p className="py-6 text-center text-sm text-muted-foreground">No contributions yet.</p>;
  return (
    <ul className="divide-y divide-rule">
      {contributions.map((c) => (
        <li key={c.id} className="flex items-center gap-3 py-2.5">
          <div className="min-w-0 flex-1">
            <p className="text-sm font-medium">{c.amountMinor < 0 ? "Withdrawal" : "Contribution"}</p>
            <p className="truncate text-xs text-muted-foreground">
              {formatDate(c.date, prefs.dateFormat)}
              {c.sourceAccountId && names.get(c.sourceAccountId) ? ` · ${names.get(c.sourceAccountId)}` : ""}
              {c.notes ? ` · ${c.notes}` : ""}
            </p>
          </div>
          <Money
            minor={c.amountMinor}
            currency={prefs.currency}
            locale={prefs.locale}
            signDisplay="always"
            tone={c.amountMinor > 0 ? "savings" : "default"}
            className="text-sm font-semibold"
          />
          <Button
            size="icon-sm"
            variant="ghost"
            aria-label="Remove this entry"
            disabled={remove.pending}
            onClick={() => void remove.run(c.id)}
          >
            <Trash2 aria-hidden />
          </Button>
        </li>
      ))}
    </ul>
  );
}
