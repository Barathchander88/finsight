"use client";

import { zodResolver } from "@hookform/resolvers/zod";
import { useState } from "react";
import { Controller, useForm, useWatch } from "react-hook-form";
import { saveTransactionAction } from "@/actions/transactions";
import { useAppPrefs } from "@/components/layout/app-prefs";
import { Button } from "@/components/ui/button";
import { Label } from "@/components/ui/label";
import { Switch } from "@/components/ui/switch";
import { Textarea } from "@/components/ui/textarea";
import { PAYMENT_METHODS } from "@/lib/data/rows";
import {
  ENTRY_TYPE_LABELS,
  ENTRY_TYPES,
  PAYMENT_METHOD_LABELS,
  type TransactionFormInput,
  transactionFormSchema,
} from "@/lib/validation/ledger";
import { CategorySelect } from "./category-select";
import { FormError, MoneyField, Segmented, SelectField, SubmitButton, TextField } from "./form-kit";
import type { AccountOption, CategoryOptions } from "./picker-types";
import { useActionForm } from "./use-action-form";

export interface TransactionInitial extends Partial<TransactionFormInput> {
  id: string;
}

const HINTS: Record<(typeof ENTRY_TYPES)[number], string> = {
  expense: "Money you spent. Card purchases go on the card account.",
  income: "Money you received. Expected salary is recorded from Income.",
  refund: "Money returned for an earlier purchase. It reduces that category's spending.",
  adjustment: "Corrects a balance without counting as income or spending.",
};

/**
 * Add or edit an income, expense, refund or balance adjustment. Transfers have
 * their own form because they move money between two accounts at once.
 */
export function TransactionForm({
  accounts,
  categories,
  initial,
  defaultAccountId,
  defaultType = "expense",
  onSaved,
}: {
  accounts: readonly AccountOption[];
  categories: CategoryOptions;
  initial?: TransactionInitial;
  defaultAccountId?: string;
  defaultType?: (typeof ENTRY_TYPES)[number];
  onSaved?: () => void;
}) {
  const prefs = useAppPrefs();
  const [addAnother, setAddAnother] = useState(false);
  const active = accounts.filter((a) => a.isActive || a.id === initial?.accountId);
  const blank: TransactionFormInput = {
    type: defaultType,
    title: "",
    amount: "",
    date: prefs.today,
    accountId: defaultAccountId ?? active[0]?.id ?? "",
    categoryId: "none",
    paymentMethod: "none",
    status: "posted",
    notes: "",
    tags: "",
    reference: "",
    direction: "decrease",
  };
  const form = useForm<TransactionFormInput>({
    resolver: zodResolver(transactionFormSchema, undefined, { raw: true }),
    defaultValues: { ...blank, ...initial },
  });
  const { submit, pending, formError } = useActionForm(form, (values) => saveTransactionAction(values, initial?.id), {
    onSuccess: () => {
      if (addAnother && !initial) {
        // Keep the account, type, date and method: the usual case is a run of similar entries.
        const keep = form.getValues();
        form.reset({
          ...blank,
          type: keep.type,
          accountId: keep.accountId,
          date: keep.date,
          paymentMethod: keep.paymentMethod,
          status: keep.status,
        });
        form.setFocus("title");
        return;
      }
      onSaved?.();
    },
  });
  const [type, status, date] = useWatch({ control: form.control, name: ["type", "status", "date"] });
  const errors = form.formState.errors;
  const groups = type === "income" ? categories.income : categories.expense;
  const future = typeof date === "string" && date > prefs.today;

  return (
    <form onSubmit={submit} noValidate className="grid gap-4 sm:grid-cols-2">
      {!initial && (
        <Controller
          control={form.control}
          name="type"
          render={({ field }) => (
            <Segmented
              label="Type"
              value={field.value}
              onChange={(v) => {
                field.onChange(v);
                form.setValue("categoryId", "none");
              }}
              options={ENTRY_TYPES.map((t) => ({ value: t, label: ENTRY_TYPE_LABELS[t] }))}
              className="sm:col-span-2"
            />
          )}
        />
      )}
      <p className="-mt-2 text-xs text-muted-foreground sm:col-span-2">{HINTS[type]}</p>

      <TextField
        label="Description"
        placeholder={type === "income" ? "e.g. Freelance · website fixes" : "e.g. Groceries at BigBasket"}
        error={errors.title?.message}
        wrapperClassName="sm:col-span-2"
        autoComplete="off"
        {...form.register("title")}
      />
      <MoneyField label="Amount" error={errors.amount?.message} {...form.register("amount")} />
      <TextField
        label="Date"
        type="date"
        error={errors.date?.message}
        hint={future && status === "posted" ? "Future dates need to be pending" : undefined}
        {...form.register("date")}
      />
      <Controller
        control={form.control}
        name="accountId"
        render={({ field }) => (
          <SelectField
            label="Account"
            value={field.value}
            onValueChange={field.onChange}
            options={active.map((a) => ({ value: a.id, label: a.name }))}
            error={errors.accountId?.message}
            placeholder={active.length ? "Choose an account" : "Add an account first"}
          />
        )}
      />
      {type === "adjustment" ? (
        <Controller
          control={form.control}
          name="direction"
          render={({ field }) => (
            <Segmented
              label="Balance"
              value={field.value ?? "decrease"}
              onChange={field.onChange}
              options={[
                { value: "increase", label: "Goes up" },
                { value: "decrease", label: "Goes down" },
              ]}
            />
          )}
        />
      ) : (
        <Controller
          control={form.control}
          name="categoryId"
          render={({ field }) => (
            <CategorySelect value={field.value} onValueChange={field.onChange} groups={groups} error={errors.categoryId?.message} />
          )}
        />
      )}
      <Controller
        control={form.control}
        name="paymentMethod"
        render={({ field }) => (
          <SelectField
            label="Payment method"
            optional
            value={field.value || "none"}
            onValueChange={field.onChange}
            options={[
              { value: "none", label: "Not recorded" },
              ...PAYMENT_METHODS.map((m) => ({ value: m, label: PAYMENT_METHOD_LABELS[m] })),
            ]}
          />
        )}
      />
      <TextField
        label="Tags"
        optional
        placeholder="e.g. travel, work"
        hint="Separate tags with commas"
        error={errors.tags?.message}
        {...form.register("tags")}
      />
      <div className="flex flex-col gap-1.5 sm:col-span-2">
        <Label htmlFor="tx-notes" className="text-[13px] font-medium">
          Notes <span className="font-normal text-muted-foreground">(optional)</span>
        </Label>
        <Textarea
          id="tx-notes"
          rows={2}
          className="bg-card"
          aria-invalid={Boolean(errors.notes) || undefined}
          {...form.register("notes")}
        />
        {errors.notes && <p className="text-xs font-medium text-destructive">{errors.notes.message}</p>}
      </div>
      <TextField
        label="Bank reference"
        optional
        placeholder="UTR or cheque number"
        error={errors.reference?.message}
        {...form.register("reference")}
      />
      <Controller
        control={form.control}
        name="status"
        render={({ field }) => (
          <div className="flex items-center justify-between gap-3 self-end rounded-lg border bg-card px-3 py-2">
            <div>
              <p className="text-[13px] font-medium">Pending</p>
              <p className="text-xs text-muted-foreground">Not counted until it posts</p>
            </div>
            <Switch
              checked={field.value === "pending"}
              onCheckedChange={(on) => field.onChange(on ? "pending" : "posted")}
              aria-label="Pending"
            />
          </div>
        )}
      />

      <div className="flex flex-col gap-3 sm:col-span-2">
        <FormError message={formError} />
        <div className="flex flex-wrap items-center gap-2">
          <SubmitButton pending={pending && !addAnother} onClick={() => setAddAnother(false)}>
            {initial ? "Save changes" : "Save"}
          </SubmitButton>
          {!initial && (
            <Button type="submit" variant="outline" size="lg" className="h-10" disabled={pending} onClick={() => setAddAnother(true)}>
              Save and add another
            </Button>
          )}
        </div>
      </div>
    </form>
  );
}
