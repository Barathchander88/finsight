"use client";

import { zodResolver } from "@hookform/resolvers/zod";
import { Controller, type Resolver, useForm, useWatch } from "react-hook-form";
import { updateCommitmentAction } from "@/actions/recurring";
import { createCommitmentAction } from "@/actions/setup";
import { useAppPrefs } from "@/components/layout/app-prefs";
import { COMMITMENT_KINDS } from "@/lib/data/rows";
import { INTERVAL_UNITS, RECURRENCE_FREQUENCIES, RECURRENCE_FREQUENCY_LABELS } from "@/lib/finance/schedules";
import { type CommitmentEditInput, commitmentEditSchema } from "@/lib/validation/recurring";
import { COMMITMENT_KIND_LABELS, commitmentFormSchema } from "@/lib/validation/setup";
import { CategorySelect } from "./category-select";
import type { CategoryGroupOption } from "./picker-types";
import { cn } from "@/lib/utils";
import { FormError, MoneyField, SelectField, SubmitButton, TextField } from "./form-kit";
import { useActionForm } from "./use-action-form";

/**
 * "Start from" sets the kind; the name stays the user's own ("Netflix", not
 * "Subscription"), so the list can show "Netflix" with "Subscription" beneath.
 */
const QUICK_PICKS: ReadonlyArray<{ kind: (typeof COMMITMENT_KINDS)[number]; example: string }> = [
  { kind: "rent", example: "e.g. Flat rent, PG fees" },
  { kind: "family_support", example: "e.g. Amma, Appa, Maama" },
  { kind: "bills", example: "e.g. Electricity (TNEB), Jio Fiber, Airtel postpaid" },
  { kind: "loan_payment", example: "e.g. HDFC car loan EMI, Bajaj phone EMI" },
  { kind: "subscription", example: "e.g. Netflix, Amazon Prime, Spotify" },
  { kind: "insurance", example: "e.g. LIC policy, Star Health premium" },
  { kind: "other", example: "e.g. Gym, School fees, Maid salary" },
];

export function CommitmentForm({
  onSaved,
  initial,
  accounts = [],
  categories = [],
}: {
  onSaved?: () => void;
  /** Edit an existing commitment: adds category, account and reminder fields. */
  initial?: { id: string; values: CommitmentEditInput };
  accounts?: ReadonlyArray<{ id: string; name: string }>;
  categories?: readonly CategoryGroupOption[];
}) {
  const prefs = useAppPrefs();
  const form = useForm<CommitmentEditInput>({
    // Both schemas read the same text fields; the edit schema also reads the extras.
    resolver: (initial
      ? zodResolver(commitmentEditSchema, undefined, { raw: true })
      : zodResolver(commitmentFormSchema, undefined, { raw: true })) as unknown as Resolver<CommitmentEditInput>,
    defaultValues: initial?.values ?? {
      title: "",
      kind: "rent",
      amount: "",
      frequency: "monthly",
      nextDueDate: "",
      endDate: "",
      intervalUnit: "month",
      intervalCount: "2",
    },
  });
  const { submit, pending, formError } = useActionForm(
    form,
    async (values: CommitmentEditInput) => {
      // Same rule as the server: no past due date, unless an edit keeps the stored one.
      if (values.nextDueDate && values.nextDueDate < prefs.today && values.nextDueDate !== initial?.values.nextDueDate) {
        return { ok: false, error: "Check the highlighted fields", fieldErrors: { nextDueDate: "Choose today or a later date" } };
      }
      return initial ? updateCommitmentAction(initial.id, values) : createCommitmentAction(values);
    },
    {
      onSuccess: () => {
        if (!initial) form.reset({ ...form.getValues(), title: "", amount: "", nextDueDate: "", endDate: "" });
        onSaved?.();
      },
    },
  );
  const errors = form.formState.errors;
  const frequency = useWatch({ control: form.control, name: "frequency" });
  const kind = useWatch({ control: form.control, name: "kind" });

  return (
    <form onSubmit={submit} noValidate className="grid gap-4 sm:grid-cols-2">
      {!initial && (
        <div className="sm:col-span-2">
          <p className="mb-2 text-[13px] font-medium" id="quick-picks">
            Start from
          </p>
          <div className="flex flex-wrap gap-1.5" role="group" aria-labelledby="quick-picks">
            {QUICK_PICKS.map((pick) => (
              <button
                key={pick.kind}
                type="button"
                aria-pressed={kind === pick.kind}
                onClick={() => form.setValue("kind", pick.kind)}
                className={cn(
                  "h-8 rounded-full border px-3 text-[13px] transition-colors",
                  kind === pick.kind ? "border-primary bg-primary text-primary-foreground" : "bg-card hover:bg-muted",
                )}
              >
                {COMMITMENT_KIND_LABELS[pick.kind]}
              </button>
            ))}
          </div>
        </div>
      )}
      {initial && (
        <Controller
          control={form.control}
          name="kind"
          render={({ field }) => (
            <SelectField
              label="Kind"
              value={field.value}
              onValueChange={field.onChange}
              options={COMMITMENT_KINDS.map((k) => ({ value: k, label: COMMITMENT_KIND_LABELS[k] }))}
            />
          )}
        />
      )}
      <TextField
        label="Name"
        placeholder={QUICK_PICKS.find((p) => p.kind === kind)?.example ?? "e.g. Netflix"}
        hint={`Who or what you pay. Shown as the name, with "${COMMITMENT_KIND_LABELS[kind]}" beneath it.`}
        error={errors.title?.message}
        {...form.register("title")}
      />
      <MoneyField label="Amount each time" error={errors.amount?.message} {...form.register("amount")} />
      <Controller
        control={form.control}
        name="frequency"
        render={({ field }) => (
          <SelectField
            label="Repeats"
            value={field.value}
            onValueChange={field.onChange}
            options={RECURRENCE_FREQUENCIES.map((f) => ({ value: f, label: RECURRENCE_FREQUENCY_LABELS[f] }))}
          />
        )}
      />
      <TextField label="Next due on" type="date" min={prefs.today} error={errors.nextDueDate?.message} {...form.register("nextDueDate")} />
      {frequency === "custom" && (
        <div className="grid grid-cols-[1fr_1.4fr] gap-3 sm:col-span-2">
          <TextField label="Every" inputMode="numeric" error={errors.intervalCount?.message} {...form.register("intervalCount")} />
          <Controller
            control={form.control}
            name="intervalUnit"
            render={({ field }) => (
              <SelectField
                label="Unit"
                value={field.value}
                onValueChange={field.onChange}
                options={INTERVAL_UNITS.map((u) => ({ value: u, label: `${u}s` }))}
              />
            )}
          />
        </div>
      )}
      <TextField
        label="Ends on"
        type="date"
        optional
        hint="Leave empty if it continues"
        error={errors.endDate?.message}
        {...form.register("endDate")}
      />
      {initial && (
        <>
          <Controller
            control={form.control}
            name="categoryId"
            render={({ field }) => (
              <CategorySelect value={field.value} onValueChange={field.onChange} groups={categories} error={errors.categoryId?.message} />
            )}
          />
          <Controller
            control={form.control}
            name="accountId"
            render={({ field }) => (
              <SelectField
                label="Paid from"
                optional
                value={field.value ?? "none"}
                onValueChange={field.onChange}
                options={[{ value: "none", label: "Not set" }, ...accounts.map((a) => ({ value: a.id, label: a.name }))]}
                error={errors.accountId?.message}
              />
            )}
          />
          <TextField
            label="Remind me"
            inputMode="numeric"
            hint="Days before each due date, 0 to 30"
            error={errors.reminderDays?.message}
            {...form.register("reminderDays")}
          />
        </>
      )}
      <p className="self-end pb-2 text-xs text-muted-foreground sm:col-span-1">
        FinSight reminds you before each due date. Nothing is marked paid until you confirm it.
      </p>
      <div className="flex flex-col gap-3 sm:col-span-2">
        <FormError message={formError} />
        <SubmitButton pending={pending} className="self-start">
          {initial ? "Save changes" : "Add commitment"}
        </SubmitButton>
      </div>
    </form>
  );
}
