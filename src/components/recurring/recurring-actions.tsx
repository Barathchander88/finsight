"use client";

import { zodResolver } from "@hookform/resolvers/zod";
import { Ban, CheckCircle2, MoreHorizontal, Pause, Pencil, Play, SkipForward } from "lucide-react";
import { useState } from "react";
import { Controller, useForm } from "react-hook-form";
import { confirmRecurringAction, setRuleStatusAction, skipRecurringAction } from "@/actions/recurring";
import { CommitmentForm } from "@/components/forms/commitment-form";
import { FormError, MoneyField, SelectField, SubmitButton, TextField } from "@/components/forms/form-kit";
import type { CategoryGroupOption } from "@/components/forms/picker-types";
import { useActionForm } from "@/components/forms/use-action-form";
import { useAppPrefs } from "@/components/layout/app-prefs";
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
import type { RecurringRule } from "@/lib/data/rows";
import { formatDate, type IsoDate } from "@/lib/finance/dates";
import { toDecimalString } from "@/lib/finance/money";
import { type RecurringPaymentInput, recurringPaymentSchema } from "@/lib/validation/recurring";

type AccountPick = ReadonlyArray<{ id: string; name: string }>;

function PaymentForm({
  rule,
  date,
  accounts,
  onSaved,
}: {
  rule: RecurringRule;
  date: IsoDate;
  accounts: AccountPick;
  onSaved: () => void;
}) {
  const prefs = useAppPrefs();
  const form = useForm<RecurringPaymentInput>({
    resolver: zodResolver(recurringPaymentSchema, undefined, { raw: true }),
    defaultValues: {
      ruleId: rule.id,
      scheduledDate: date,
      amount: toDecimalString(rule.amountMinor, prefs.currency),
      paidDate: date < prefs.today ? date : prefs.today,
      accountId: accounts.find((a) => a.id === rule.accountId)?.id ?? accounts[0]?.id ?? "none",
    },
  });
  const { submit, pending, formError } = useActionForm(form, confirmRecurringAction, { onSuccess: onSaved });
  const errors = form.formState.errors;
  return (
    <form onSubmit={submit} noValidate className="grid gap-4 sm:grid-cols-2">
      <MoneyField
        label="Amount paid"
        hint="Change it if this bill came to a different amount"
        error={errors.amount?.message}
        {...form.register("amount")}
      />
      <TextField label="Paid on" type="date" max={prefs.today} error={errors.paidDate?.message} {...form.register("paidDate")} />
      <Controller
        control={form.control}
        name="accountId"
        render={({ field }) => (
          <SelectField
            label="Paid from"
            value={field.value}
            onValueChange={field.onChange}
            options={accounts.map((a) => ({ value: a.id, label: a.name }))}
            error={errors.accountId?.message}
            className="sm:col-span-2"
          />
        )}
      />
      <div className="flex flex-col gap-3 sm:col-span-2">
        <FormError message={formError} />
        <SubmitButton pending={pending} className="self-start">
          Mark as paid
        </SubmitButton>
      </div>
    </form>
  );
}

/** Mark the earliest due payment of a commitment paid, or skip it. */
export function DuePaymentActions({ rule, date, accounts }: { rule: RecurringRule; date: IsoDate; accounts: AccountPick }) {
  const [open, setOpen] = useState(false);
  const skip = useServerAction(skipRecurringAction);
  return (
    <div className="flex items-center gap-1">
      <Button size="sm" variant="outline" onClick={() => setOpen(true)}>
        <CheckCircle2 aria-hidden />
        Paid
      </Button>
      <Button
        size="icon-sm"
        variant="ghost"
        aria-label={`Skip ${rule.title} on ${formatDate(date)}`}
        title="Skip this one"
        disabled={skip.pending}
        onClick={() => void skip.run({ ruleId: rule.id, scheduledDate: date })}
      >
        <SkipForward aria-hidden />
      </Button>
      <Dialog open={open} onOpenChange={setOpen}>
        <DialogContent className="sm:max-w-lg">
          <DialogHeader>
            <DialogTitle className="font-heading text-xl">Pay {rule.title}</DialogTitle>
            <DialogDescription>
              Records the payment due on {formatDate(date)} as an expense and moves the schedule to the next date.
            </DialogDescription>
          </DialogHeader>
          {accounts.length === 0 ? (
            <p className="text-sm text-muted-foreground">Add an account first, so FinSight knows where the money came from.</p>
          ) : (
            <PaymentForm rule={rule} date={date} accounts={accounts} onSaved={() => setOpen(false)} />
          )}
        </DialogContent>
      </Dialog>
    </div>
  );
}

/** Edit, pause, resume or cancel a commitment. */
export function RuleActions({
  rule,
  accounts,
  categories,
}: {
  rule: RecurringRule;
  accounts: AccountPick;
  categories: readonly CategoryGroupOption[];
}) {
  const prefs = useAppPrefs();
  const [open, setOpen] = useState(false);
  const status = useServerAction(setRuleStatusAction);
  const set = (s: RecurringRule["status"]) => void status.run(rule.id, s);
  const editable = rule.transactionType === "expense";

  return (
    <>
      <DropdownMenu>
        <DropdownMenuTrigger asChild>
          <Button size="icon-sm" variant="ghost" aria-label={`Actions for ${rule.title}`} disabled={status.pending}>
            <MoreHorizontal aria-hidden />
          </Button>
        </DropdownMenuTrigger>
        <DropdownMenuContent align="end">
          {editable && (
            <DropdownMenuItem onSelect={() => setOpen(true)}>
              <Pencil aria-hidden />
              Edit details
            </DropdownMenuItem>
          )}
          {rule.status === "active" && (
            <DropdownMenuItem onSelect={() => set("paused")}>
              <Pause aria-hidden />
              Pause
            </DropdownMenuItem>
          )}
          {rule.status !== "active" && (
            <DropdownMenuItem onSelect={() => set("active")}>
              <Play aria-hidden />
              Resume
            </DropdownMenuItem>
          )}
          {rule.status !== "cancelled" && (
            <>
              <DropdownMenuSeparator />
              <DropdownMenuItem variant="destructive" onSelect={() => set("cancelled")}>
                <Ban aria-hidden />
                Cancel commitment
              </DropdownMenuItem>
            </>
          )}
        </DropdownMenuContent>
      </DropdownMenu>
      {editable && (
        <Dialog open={open} onOpenChange={setOpen}>
          <DialogContent className="max-h-[90dvh] overflow-y-auto sm:max-w-2xl">
            <DialogHeader>
              <DialogTitle className="font-heading text-xl">Edit {rule.title}</DialogTitle>
              <DialogDescription>Changes apply from the next due date. Payments already recorded stay as they are.</DialogDescription>
            </DialogHeader>
            <CommitmentForm
              accounts={accounts}
              categories={categories}
              onSaved={() => setOpen(false)}
              initial={{
                id: rule.id,
                values: {
                  title: rule.title,
                  kind: rule.kind,
                  amount: toDecimalString(rule.amountMinor, prefs.currency),
                  frequency: rule.frequency,
                  nextDueDate: rule.nextDueDate,
                  endDate: rule.endDate ?? "",
                  intervalUnit: rule.config.interval?.unit ?? "month",
                  intervalCount: String(rule.config.interval?.count ?? 2),
                  categoryId: rule.categoryId ?? "none",
                  accountId: rule.accountId ?? "none",
                  reminderDays: String(rule.reminderDays),
                },
              }}
            />
          </DialogContent>
        </Dialog>
      )}
    </>
  );
}
