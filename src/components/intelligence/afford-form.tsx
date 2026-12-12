"use client";

import { zodResolver } from "@hookform/resolvers/zod";
import { usePathname, useRouter } from "next/navigation";
import { useMemo, useState, useTransition } from "react";
import { Controller, useForm } from "react-hook-form";
import { CategorySelect } from "@/components/forms/category-select";
import { FormError, MoneyField, SubmitButton, TextField } from "@/components/forms/form-kit";
import type { CategoryGroupOption } from "@/components/forms/picker-types";
import { addDays, type IsoDate } from "@/lib/finance/dates";
import { AFFORD_HORIZON_DAYS, type AffordFormInput, affordFormSchema } from "@/lib/intelligence/affordability";

/**
 * The question, checked in the browser with the same Zod schema the server
 * uses on the URL. Submitting only changes the address (?amount=…), so the
 * answer is a plain page anyone can reload; nothing is saved.
 */
export function AffordForm({
  today,
  defaults,
  serverErrors,
  categories,
}: {
  today: IsoDate;
  defaults: AffordFormInput;
  serverErrors: Partial<Record<keyof AffordFormInput, string>>;
  categories: CategoryGroupOption[];
}) {
  const schema = useMemo(() => affordFormSchema(today), [today]);
  const router = useRouter();
  const pathname = usePathname();
  const [pending, startTransition] = useTransition();
  const [error, setError] = useState<string | null>(null);
  const form = useForm<AffordFormInput>({ resolver: zodResolver(schema, undefined, { raw: true }), defaultValues: defaults });
  const errors = form.formState.errors;

  const submit = form.handleSubmit((values) => {
    const parsed = schema.safeParse(values);
    if (!parsed.success) return setError("Check the highlighted fields");
    setError(null);
    const qs = new URLSearchParams({ amount: values.amount.trim() });
    if (values.date.trim()) qs.set("date", values.date.trim());
    if (values.label.trim()) qs.set("label", values.label.trim());
    if (values.category) qs.set("category", values.category);
    startTransition(() => router.push(`${pathname}?${qs.toString()}`, { scroll: false }));
  });

  return (
    <form onSubmit={submit} noValidate className="grid gap-4 sm:grid-cols-2" aria-label="Can I afford it?">
      <MoneyField
        label="How much"
        placeholder="e.g. 45,000"
        error={errors.amount?.message ?? serverErrors.amount}
        {...form.register("amount")}
      />
      <TextField
        label="When"
        type="date"
        min={today}
        max={addDays(today, AFFORD_HORIZON_DAYS)}
        hint="Leave empty for today"
        optional
        error={errors.date?.message ?? serverErrors.date}
        {...form.register("date")}
      />
      <TextField
        label="What for"
        optional
        placeholder="e.g. new phone"
        error={errors.label?.message ?? serverErrors.label}
        {...form.register("label")}
      />
      <Controller
        control={form.control}
        name="category"
        render={({ field }) => (
          <CategorySelect
            value={field.value}
            onValueChange={(v) => field.onChange(v === "none" ? "" : v)}
            groups={categories}
            error={errors.category?.message ?? serverErrors.category}
          />
        )}
      />
      <div className="flex flex-col gap-3 sm:col-span-2">
        <FormError message={error} />
        <div>
          <SubmitButton pending={pending} className="min-h-11">
            Check
          </SubmitButton>
        </div>
      </div>
    </form>
  );
}
