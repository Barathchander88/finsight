"use client";

import { zodResolver } from "@hookform/resolvers/zod";
import { Controller, useForm, useWatch } from "react-hook-form";
import { saveBudgetAction } from "@/actions/budgets";
import { FormError, MoneyField, SelectField, SubmitButton, TextField } from "@/components/forms/form-kit";
import type { CategoryGroupOption } from "@/components/forms/picker-types";
import { useActionForm } from "@/components/forms/use-action-form";
import { Label } from "@/components/ui/label";
import { Switch } from "@/components/ui/switch";
import { BUDGET_PERIOD_LABELS, BUDGET_PERIODS, type BudgetFormInput, budgetFormSchema } from "@/lib/validation/budgets";

export function BudgetForm({
  categories,
  initial,
  defaults,
  onSaved,
}: {
  categories: readonly CategoryGroupOption[];
  /** Edit an existing budget instead of adding one. */
  initial?: { id: string; values: BudgetFormInput };
  /** Prefill a new budget (e.g. from "spending without a budget"). */
  defaults?: Partial<BudgetFormInput>;
  onSaved?: () => void;
}) {
  const form = useForm<BudgetFormInput>({
    resolver: zodResolver(budgetFormSchema, undefined, { raw: true }),
    defaultValues: initial?.values ?? {
      name: "",
      categoryId: "none",
      amount: "",
      period: "monthly",
      startDate: "",
      endDate: "",
      rollover: false,
      alertThreshold: "75",
      ...defaults,
    },
  });
  const { submit, pending, formError } = useActionForm(form, (values: BudgetFormInput) => saveBudgetAction(values, initial?.id), {
    onSuccess: () => onSaved?.(),
  });
  const errors = form.formState.errors;
  const period = useWatch({ control: form.control, name: "period" });

  const categoryOptions = [
    { value: "none", label: "All spending" },
    ...categories.flatMap((g) => [
      { value: g.id, label: g.name },
      ...g.children.map((c) => ({ value: c.id, label: `${g.name} › ${c.name}` })),
    ]),
  ];

  return (
    <form onSubmit={submit} noValidate className="grid gap-4 sm:grid-cols-2">
      <TextField label="Name" placeholder="e.g. Food" error={errors.name?.message} {...form.register("name")} />
      <Controller
        control={form.control}
        name="categoryId"
        render={({ field }) => (
          <SelectField
            label="Covers"
            value={field.value ?? "none"}
            onValueChange={(value) => {
              field.onChange(value);
              if (!form.getValues("name"))
                form.setValue(
                  "name",
                  categoryOptions
                    .find((o) => o.value === value)
                    ?.label.split(" › ")
                    .at(-1) ?? "",
                );
            }}
            options={categoryOptions}
            hint="A category includes its sub-categories"
            error={errors.categoryId?.message}
          />
        )}
      />
      <MoneyField label="Amount" hint="For each period" error={errors.amount?.message} {...form.register("amount")} />
      <Controller
        control={form.control}
        name="period"
        render={({ field }) => (
          <SelectField
            label="Repeats"
            value={field.value}
            onValueChange={field.onChange}
            options={BUDGET_PERIODS.map((p) => ({ value: p, label: BUDGET_PERIOD_LABELS[p] }))}
            error={errors.period?.message}
          />
        )}
      />
      <TextField
        label="Starts on"
        type="date"
        hint={period === "monthly" ? "Use the 1st for calendar months, or your payday" : undefined}
        error={errors.startDate?.message}
        {...form.register("startDate")}
      />
      <TextField
        label="Ends on"
        type="date"
        optional={period !== "custom"}
        hint={period === "custom" ? undefined : "Leave empty to keep it going"}
        error={errors.endDate?.message}
        {...form.register("endDate")}
      />
      <TextField
        label="Warn me at"
        inputMode="numeric"
        hint="Percent of the budget used, 1 to 100"
        error={errors.alertThreshold?.message}
        {...form.register("alertThreshold")}
      />
      <Controller
        control={form.control}
        name="rollover"
        render={({ field }) => (
          <div className="flex flex-col gap-1.5">
            <div className="flex items-center justify-between gap-3 rounded-lg border bg-card px-3 py-2.5">
              <Label htmlFor="budget-rollover" className="text-[13px] font-medium">
                Carry over what&apos;s unspent
              </Label>
              <Switch id="budget-rollover" checked={field.value} onCheckedChange={field.onChange} disabled={period === "custom"} />
            </div>
            <p className={errors.rollover ? "text-xs text-destructive" : "text-xs text-muted-foreground"}>
              {errors.rollover?.message ?? "Only the previous period's leftover carries, never an overspend."}
            </p>
          </div>
        )}
      />
      <div className="flex flex-col gap-3 sm:col-span-2">
        <FormError message={formError} />
        <SubmitButton pending={pending} className="self-start">
          {initial ? "Save changes" : "Add budget"}
        </SubmitButton>
      </div>
    </form>
  );
}
