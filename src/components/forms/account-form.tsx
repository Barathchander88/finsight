"use client";

import { zodResolver } from "@hookform/resolvers/zod";
import { Controller, useForm, useWatch } from "react-hook-form";
import { updateAccountAction } from "@/actions/accounts";
import { createAccountAction } from "@/actions/setup";
import { useAppPrefs } from "@/components/layout/app-prefs";
import { ACCOUNT_TYPES } from "@/lib/data/rows";
import { SUPPORTED_CURRENCIES } from "@/lib/validation/common";
import { ACCOUNT_TYPE_LABELS, type AccountFormInput, accountFormSchema } from "@/lib/validation/setup";
import { FormError, MoneyField, SelectField, SubmitButton, TextField } from "./form-kit";
import { useActionForm } from "./use-action-form";

export function AccountForm({
  onSaved,
  submitLabel,
  initial,
  defaultType = "savings",
}: {
  /** Called after a save; a new account passes its id and name (e.g. to select it). */
  onSaved?: (created?: { id: string; name: string }) => void;
  submitLabel?: string;
  /** Account type to start with, e.g. "credit_card" when adding a card from the debt form. */
  defaultType?: AccountFormInput["type"];
  /** Edit an existing account instead of adding one. */
  initial?: { id: string; values: AccountFormInput };
}) {
  const prefs = useAppPrefs();
  const form = useForm<AccountFormInput>({
    resolver: zodResolver(accountFormSchema, undefined, { raw: true }),
    defaultValues: initial?.values ?? {
      name: "",
      type: defaultType,
      institution: "",
      currency: prefs.currency,
      openingBalance: "",
      openingBalanceDate: prefs.today,
    },
  });
  const { submit, pending, formError } = useActionForm(
    form,
    initial ? (values: AccountFormInput) => updateAccountAction(initial.id, values) : createAccountAction,
    {
      onSuccess: (result) => {
        const name = form.getValues("name").trim();
        if (!initial) form.reset({ ...form.getValues(), name: "", institution: "", openingBalance: "" });
        onSaved?.(!initial && result.data ? { id: result.data.id, name } : undefined);
      },
    },
  );
  const type = useWatch({ control: form.control, name: "type" });
  const isCard = type === "credit_card";
  const errors = form.formState.errors;

  return (
    <form onSubmit={submit} noValidate className="grid gap-4 sm:grid-cols-2">
      <TextField
        label="Account name"
        placeholder={isCard ? "e.g. HDFC Millennia card" : "e.g. SBI savings"}
        error={errors.name?.message}
        wrapperClassName="sm:col-span-2"
        {...form.register("name")}
      />
      <Controller
        control={form.control}
        name="type"
        render={({ field }) => (
          <SelectField
            label="Type"
            value={field.value}
            onValueChange={field.onChange}
            options={ACCOUNT_TYPES.map((t) => ({ value: t, label: ACCOUNT_TYPE_LABELS[t] }))}
            error={errors.type?.message}
          />
        )}
      />
      <TextField
        label="Bank or provider"
        optional
        placeholder="e.g. HDFC Bank"
        error={errors.institution?.message}
        {...form.register("institution")}
      />
      <MoneyField
        label={isCard ? (initial ? "Opening amount owed" : "Amount you owe on it") : initial ? "Opening balance" : "Balance"}
        hint={isCard ? "What the card statement says is outstanding" : "Use a minus sign for an overdraft"}
        error={errors.openingBalance?.message}
        {...form.register("openingBalance")}
      />
      <TextField
        label="Balance as of"
        type="date"
        max={prefs.today}
        hint="Entries dated after this day will adjust it"
        error={errors.openingBalanceDate?.message}
        {...form.register("openingBalanceDate")}
      />
      <Controller
        control={form.control}
        name="currency"
        render={({ field }) => (
          <SelectField
            label="Currency"
            value={field.value}
            onValueChange={field.onChange}
            options={SUPPORTED_CURRENCIES.map((c) => ({ value: c.code, label: c.label }))}
            error={errors.currency?.message}
            hint={field.value !== prefs.currency ? "Accounts in another currency are listed but not added to your totals yet" : undefined}
          />
        )}
      />
      <div className="flex flex-col gap-3 sm:col-span-2">
        <FormError message={formError} />
        <SubmitButton pending={pending} className="self-start">
          {submitLabel ?? (initial ? "Save changes" : "Add account")}
        </SubmitButton>
      </div>
    </form>
  );
}
