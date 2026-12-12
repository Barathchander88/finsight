"use client";

import { zodResolver } from "@hookform/resolvers/zod";
import { CheckCircle2, MoreHorizontal, Pause, Pencil, Play, Plus } from "lucide-react";
import { useState } from "react";
import { Controller, useForm } from "react-hook-form";
import { recordIncomeAction, setIncomeSourceActiveAction, setIncomeStatusAction } from "@/actions/income";
import { FormError, MoneyField, SelectField, SubmitButton, TextField } from "@/components/forms/form-kit";
import { IncomeForm } from "@/components/forms/income-form";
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
import type { IncomeSource } from "@/lib/data/rows";
import { formatDate, type IsoDate } from "@/lib/finance/dates";
import { toDecimalString } from "@/lib/finance/money";
import { type IncomeReceiptInput, incomeReceiptSchema } from "@/lib/validation/income-ops";
import type { IncomeFormInput } from "@/lib/validation/setup";

type AccountPick = ReadonlyArray<{ id: string; name: string }>;

interface ReceiptTarget {
  sourceId: string;
  sourceName: string;
  /** null for irregular income. */
  expectedDate: IsoDate | null;
  amountMinor: number;
  defaultAccountId: string | null;
}

function ReceiptForm({ target, accounts, onSaved }: { target: ReceiptTarget; accounts: AccountPick; onSaved: () => void }) {
  const prefs = useAppPrefs();
  const fallback = accounts.find((a) => a.id === target.defaultAccountId)?.id ?? accounts[0]?.id ?? "none";
  const form = useForm<IncomeReceiptInput>({
    resolver: zodResolver(incomeReceiptSchema, undefined, { raw: true }),
    defaultValues: {
      sourceId: target.sourceId,
      expectedDate: target.expectedDate ?? "",
      amount: target.amountMinor > 0 ? toDecimalString(target.amountMinor, prefs.currency) : "",
      receivedDate: target.expectedDate && target.expectedDate < prefs.today ? target.expectedDate : prefs.today,
      accountId: fallback,
    },
  });
  const { submit, pending, formError } = useActionForm(form, recordIncomeAction, { onSuccess: onSaved });
  const errors = form.formState.errors;

  return (
    <form onSubmit={submit} noValidate className="grid gap-4 sm:grid-cols-2">
      <MoneyField
        label="Amount received"
        hint={target.expectedDate ? "Less than expected? FinSight keeps the rest on the list as partly received." : undefined}
        error={errors.amount?.message}
        {...form.register("amount")}
      />
      <TextField
        label="Received on"
        type="date"
        max={prefs.today}
        error={errors.receivedDate?.message}
        {...form.register("receivedDate")}
      />
      <Controller
        control={form.control}
        name="accountId"
        render={({ field }) => (
          <SelectField
            label="Paid into"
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
          Record as received
        </SubmitButton>
      </div>
    </form>
  );
}

function ReceiptDialog({
  open,
  onOpenChange,
  target,
  accounts,
}: {
  open: boolean;
  onOpenChange: (o: boolean) => void;
  target: ReceiptTarget;
  accounts: AccountPick;
}) {
  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="sm:max-w-lg">
        <DialogHeader>
          <DialogTitle className="font-heading text-xl">Pay from {target.sourceName}</DialogTitle>
          <DialogDescription>
            {target.expectedDate
              ? `Settles the payment expected on ${formatDate(target.expectedDate)}. It's added to your income and the account balance.`
              : "Adds this payment to your income and the account balance."}
          </DialogDescription>
        </DialogHeader>
        {accounts.length === 0 ? (
          <p className="text-sm text-muted-foreground">Add an account first, so FinSight knows where the money arrived.</p>
        ) : (
          <ReceiptForm target={target} accounts={accounts} onSaved={() => onOpenChange(false)} />
        )}
      </DialogContent>
    </Dialog>
  );
}

/** Mark an expected payment received, delayed or not coming. */
export function ExpectedPaymentActions({ target, accounts }: { target: ReceiptTarget & { expectedDate: IsoDate }; accounts: AccountPick }) {
  const [open, setOpen] = useState(false);
  const status = useServerAction(setIncomeStatusAction);
  const mark = (s: "delayed" | "cancelled") => void status.run({ sourceId: target.sourceId, expectedDate: target.expectedDate, status: s });

  return (
    <div className="flex items-center gap-1">
      <Button size="sm" variant="outline" onClick={() => setOpen(true)}>
        <CheckCircle2 aria-hidden />
        Received
      </Button>
      <DropdownMenu>
        <DropdownMenuTrigger asChild>
          <Button
            size="icon-sm"
            variant="ghost"
            aria-label={`More for ${target.sourceName} on ${formatDate(target.expectedDate)}`}
            disabled={status.pending}
          >
            <MoreHorizontal aria-hidden />
          </Button>
        </DropdownMenuTrigger>
        <DropdownMenuContent align="end">
          <DropdownMenuItem onSelect={() => mark("delayed")}>Mark as delayed</DropdownMenuItem>
          <DropdownMenuItem onSelect={() => mark("cancelled")}>Not coming this time</DropdownMenuItem>
        </DropdownMenuContent>
      </DropdownMenu>
      <ReceiptDialog open={open} onOpenChange={setOpen} target={target} accounts={accounts} />
    </div>
  );
}

/** Record a payment from irregular income (freelance, gifts…). */
export function RecordPaymentButton({ source, accounts }: { source: IncomeSource; accounts: AccountPick }) {
  const [open, setOpen] = useState(false);
  return (
    <>
      <Button size="sm" variant="outline" onClick={() => setOpen(true)}>
        <Plus aria-hidden />
        Record payment
      </Button>
      <ReceiptDialog
        open={open}
        onOpenChange={setOpen}
        accounts={accounts}
        target={{
          sourceId: source.id,
          sourceName: source.name,
          expectedDate: null,
          amountMinor: 0,
          defaultAccountId: source.defaultAccountId,
        }}
      />
    </>
  );
}

export function incomeFormValues(source: IncomeSource, currency: string): IncomeFormInput {
  const payDays = source.config.payDays;
  return {
    name: source.name,
    incomeType: source.incomeType,
    netAmount: toDecimalString(source.netAmountMinor, currency),
    grossAmount: source.grossMinor !== null ? toDecimalString(source.grossMinor, currency) : "",
    deductions: source.deductionsMinor !== null ? toDecimalString(source.deductionsMinor, currency) : "",
    frequency: source.frequency,
    nextExpectedDate: source.nextExpectedDate ?? "",
    payDay1: String(payDays?.[0] ?? 1),
    payDay2: String(payDays?.[1] ?? 15),
    intervalUnit: source.config.interval?.unit ?? "week",
    intervalCount: String(source.config.interval?.count ?? 3),
    defaultAccountId: source.defaultAccountId ?? "none",
  };
}

/** Edit, pause or resume an income source. */
export function SourceActions({ source, accounts }: { source: IncomeSource; accounts: AccountPick }) {
  const prefs = useAppPrefs();
  const [open, setOpen] = useState(false);
  const active = useServerAction(setIncomeSourceActiveAction);

  return (
    <>
      <DropdownMenu>
        <DropdownMenuTrigger asChild>
          <Button size="icon-sm" variant="ghost" aria-label={`Actions for ${source.name}`}>
            <MoreHorizontal aria-hidden />
          </Button>
        </DropdownMenuTrigger>
        <DropdownMenuContent align="end">
          <DropdownMenuItem onSelect={() => setOpen(true)}>
            <Pencil aria-hidden />
            Edit details
          </DropdownMenuItem>
          <DropdownMenuSeparator />
          <DropdownMenuItem onSelect={() => void active.run(source.id, !source.isActive)} disabled={active.pending}>
            {source.isActive ? <Pause aria-hidden /> : <Play aria-hidden />}
            {source.isActive ? "Pause (stop expecting pay)" : "Resume"}
          </DropdownMenuItem>
        </DropdownMenuContent>
      </DropdownMenu>
      <Dialog open={open} onOpenChange={setOpen}>
        <DialogContent className="max-h-[90dvh] overflow-y-auto sm:max-w-2xl">
          <DialogHeader>
            <DialogTitle className="font-heading text-xl">Edit {source.name}</DialogTitle>
            <DialogDescription>Changes apply to future expected pay. Money already received stays as recorded.</DialogDescription>
          </DialogHeader>
          <IncomeForm
            accounts={accounts}
            onSaved={() => setOpen(false)}
            initial={{ id: source.id, values: incomeFormValues(source, prefs.currency) }}
          />
        </DialogContent>
      </Dialog>
    </>
  );
}
