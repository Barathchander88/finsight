"use client";

import { zodResolver } from "@hookform/resolvers/zod";
import { ArrowRight } from "lucide-react";
import { Controller, useForm, useWatch } from "react-hook-form";
import { saveTransferAction } from "@/actions/transactions";
import { useAppPrefs } from "@/components/layout/app-prefs";
import { Switch } from "@/components/ui/switch";
import { type TransferFormInput, transferFormSchema } from "@/lib/validation/ledger";
import { FormError, MoneyField, SelectField, SubmitButton, TextField } from "./form-kit";
import type { AccountOption } from "./picker-types";
import { useActionForm } from "./use-action-form";

/**
 * Money moving between two of your own accounts, including paying a credit
 * card from a bank account. Saved as two linked entries in one step, and never
 * counted as income or spending.
 */
export function TransferForm({
  accounts,
  initial,
  onSaved,
}: {
  accounts: readonly AccountOption[];
  initial?: Partial<TransferFormInput> & { groupId: string };
  onSaved?: () => void;
}) {
  const prefs = useAppPrefs();
  const active = accounts.filter((a) => a.isActive || a.id === initial?.fromAccountId || a.id === initial?.toAccountId);
  const assets = active.filter((a) => a.nature === "asset");
  const card = active.find((a) => a.nature === "liability");
  const form = useForm<TransferFormInput>({
    resolver: zodResolver(transferFormSchema, undefined, { raw: true }),
    defaultValues: {
      fromAccountId: assets[0]?.id ?? "",
      toAccountId: card?.id ?? assets[1]?.id ?? "",
      amount: "",
      date: prefs.today,
      title: "",
      status: "posted",
      notes: "",
      ...initial,
    },
  });
  const { submit, pending, formError } = useActionForm(form, (values) => saveTransferAction(values, initial?.groupId), {
    onSuccess: () => onSaved?.(),
  });
  const [from, to] = useWatch({ control: form.control, name: ["fromAccountId", "toAccountId"] });
  const toCard = active.find((a) => a.id === to)?.nature === "liability";
  const fromCard = active.find((a) => a.id === from)?.nature === "liability";
  const errors = form.formState.errors;
  const options = active.map((a) => ({ value: a.id, label: `${a.name}${a.nature === "liability" ? " (card)" : ""}` }));

  if (active.length < 2) {
    return <p className="text-sm text-muted-foreground">Add a second account to move money between them.</p>;
  }

  return (
    <form onSubmit={submit} noValidate className="grid gap-4 sm:grid-cols-[1fr_auto_1fr]">
      <Controller
        control={form.control}
        name="fromAccountId"
        render={({ field }) => (
          <SelectField
            label="From"
            value={field.value}
            onValueChange={field.onChange}
            options={options}
            error={errors.fromAccountId?.message}
          />
        )}
      />
      <ArrowRight className="mt-9 hidden size-4 text-muted-foreground sm:block" aria-hidden />
      <Controller
        control={form.control}
        name="toAccountId"
        render={({ field }) => (
          <SelectField
            label="To"
            value={field.value}
            onValueChange={field.onChange}
            options={options}
            error={errors.toAccountId?.message}
          />
        )}
      />
      <p className="-mt-1 text-xs text-muted-foreground sm:col-span-3">
        {toCard
          ? "Paying a card: the purchases were already counted as spending, so this payment is not counted again."
          : fromCard
            ? "Money drawn from a card (such as a cash advance) increases what you owe."
            : "Moving money between your own accounts doesn't change income, spending or net worth."}
      </p>
      <MoneyField label="Amount" error={errors.amount?.message} {...form.register("amount")} />
      <span className="hidden sm:block" />
      <TextField label="Date" type="date" error={errors.date?.message} {...form.register("date")} />
      <TextField
        label="Description"
        optional
        placeholder={toCard ? "Credit card bill" : "Transfer"}
        wrapperClassName="sm:col-span-3"
        {...form.register("title")}
      />
      <Controller
        control={form.control}
        name="status"
        render={({ field }) => (
          <label className="flex items-center gap-3 text-sm sm:col-span-3">
            <Switch checked={field.value === "pending"} onCheckedChange={(on) => field.onChange(on ? "pending" : "posted")} />
            Pending (not yet cleared)
          </label>
        )}
      />
      <div className="flex flex-col gap-3 sm:col-span-3">
        <FormError message={formError} />
        <SubmitButton pending={pending} className="self-start">
          {initial ? "Save changes" : "Record transfer"}
        </SubmitButton>
      </div>
    </form>
  );
}
