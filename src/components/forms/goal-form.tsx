"use client";

import { zodResolver } from "@hookform/resolvers/zod";
import { Target } from "lucide-react";
import { useMemo } from "react";
import { Controller, useForm, useWatch } from "react-hook-form";
import { updateGoalAction } from "@/actions/goals";
import { createGoalAction } from "@/actions/setup";
import { useAppPrefs } from "@/components/layout/app-prefs";
import { Money } from "@/components/shared/money";
import { goalProgress } from "@/lib/calculations/goals";
import { GOAL_CATEGORIES } from "@/lib/data/rows";
import { isIsoDate } from "@/lib/finance/dates";
import { parseMoney } from "@/lib/finance/money";
import { GOAL_CATEGORY_LABELS, type GoalFormInput, goalFormSchema } from "@/lib/validation/setup";
import { FormError, MoneyField, Segmented, SelectField, SubmitButton, TextField } from "./form-kit";
import { useActionForm } from "./use-action-form";

export function GoalForm({
  onSaved,
  initial,
}: {
  onSaved?: () => void;
  /** Edit an existing goal. The saved amount is kept by its contributions, so it isn't editable here. */
  initial?: { id: string; values: GoalFormInput; savedMinor: number };
}) {
  const prefs = useAppPrefs();
  const form = useForm<GoalFormInput>({
    resolver: zodResolver(goalFormSchema, undefined, { raw: true }),
    defaultValues: initial?.values ?? { name: "", category: "emergency_fund", target: "", saved: "", targetDate: "", priority: "medium" },
  });
  const { submit, pending, formError } = useActionForm(
    form,
    initial ? (values: GoalFormInput) => updateGoalAction(initial.id, values) : createGoalAction,
    {
      onSuccess: () => {
        if (!initial) form.reset({ name: "", category: "custom", target: "", saved: "", targetDate: "", priority: "medium" });
        onSaved?.();
      },
    },
  );
  const errors = form.formState.errors;
  const [target, saved, targetDate] = useWatch({ control: form.control, name: ["target", "saved", "targetDate"] });

  const plan = useMemo(() => {
    const t = parseMoney(target ?? "", "INR", { allowZero: false });
    const s = initial
      ? { ok: true as const, minor: initial.savedMinor }
      : saved
        ? parseMoney(saved, "INR")
        : { ok: true as const, minor: 0 };
    if (!t.ok || !s.ok) return null;
    return goalProgress(
      {
        id: "draft",
        name: "",
        targetMinor: t.minor,
        currentMinor: s.minor,
        targetDate: targetDate && isIsoDate(targetDate) ? targetDate : null,
      },
      prefs.today,
    );
  }, [target, saved, targetDate, prefs.today, initial]);

  return (
    <form onSubmit={submit} noValidate className="grid gap-4 sm:grid-cols-2">
      <TextField label="Goal" placeholder="e.g. Emergency fund" error={errors.name?.message} {...form.register("name")} />
      <Controller
        control={form.control}
        name="category"
        render={({ field }) => (
          <SelectField
            label="Category"
            value={field.value}
            onValueChange={(value) => {
              field.onChange(value);
              if (!form.getValues("name")) form.setValue("name", GOAL_CATEGORY_LABELS[value as keyof typeof GOAL_CATEGORY_LABELS]);
            }}
            options={GOAL_CATEGORIES.map((c) => ({ value: c, label: GOAL_CATEGORY_LABELS[c] }))}
          />
        )}
      />
      <MoneyField label="Target amount" error={errors.target?.message} {...form.register("target")} />
      {initial ? (
        <div className="flex flex-col justify-end gap-1 text-sm">
          <span className="text-[13px] font-medium">Saved so far</span>
          <span className="flex h-10 items-center rounded-lg border border-dashed px-3 text-muted-foreground">
            <Money
              minor={initial.savedMinor}
              currency={prefs.currency}
              locale={prefs.locale}
              trim
              className="font-semibold text-foreground"
            />
            <span className="ml-auto text-xs">change with Add money</span>
          </span>
        </div>
      ) : (
        <MoneyField label="Already saved" optional error={errors.saved?.message} {...form.register("saved")} />
      )}
      <TextField
        label="Target date"
        type="date"
        optional
        min={initial ? undefined : prefs.today}
        error={errors.targetDate?.message}
        {...form.register("targetDate")}
      />
      <Controller
        control={form.control}
        name="priority"
        render={({ field }) => (
          <Segmented
            label="Priority"
            value={field.value}
            onChange={field.onChange}
            options={[
              { value: "high", label: "High" },
              { value: "medium", label: "Medium" },
              { value: "low", label: "Low" },
            ]}
          />
        )}
      />

      {plan && (
        <div className="flex gap-3 rounded-xl border border-dashed bg-muted/40 p-4 text-sm sm:col-span-2" aria-live="polite">
          <Target className="mt-0.5 size-4 shrink-0 text-savings" aria-hidden />
          <p className="text-muted-foreground">
            {plan.status === "achieved" ? (
              "You've already reached this target."
            ) : plan.requiredMonthlyMinor !== null && plan.monthsLeft ? (
              <>
                Save{" "}
                <Money
                  minor={plan.requiredMonthlyMinor}
                  currency={prefs.currency}
                  locale={prefs.locale}
                  trim
                  className="font-semibold text-foreground"
                />{" "}
                a month for {plan.monthsLeft} month{plan.monthsLeft === 1 ? "" : "s"} (including this one) to reach it. Rounded up so you
                never fall short.
              </>
            ) : (
              <>
                <Money
                  minor={plan.remainingMinor}
                  currency={prefs.currency}
                  locale={prefs.locale}
                  trim
                  className="font-semibold text-foreground"
                />{" "}
                to go. Add a target date to get a monthly amount.
              </>
            )}
          </p>
        </div>
      )}

      <div className="flex flex-col gap-3 sm:col-span-2">
        <FormError message={formError} />
        <SubmitButton pending={pending} className="self-start">
          {initial ? "Save changes" : "Add goal"}
        </SubmitButton>
      </div>
    </form>
  );
}
