"use client";

import { zodResolver } from "@hookform/resolvers/zod";
import { CalendarClock, ChevronDown } from "lucide-react";
import { useMemo, useState } from "react";
import { Controller, useForm, useWatch } from "react-hook-form";
import { updateIncomeSourceAction } from "@/actions/income";
import { createIncomeSourceAction } from "@/actions/setup";
import { useAppPrefs } from "@/components/layout/app-prefs";
import { Money } from "@/components/shared/money";
import { INCOME_TYPES } from "@/lib/data/rows";
import { addDays, formatDayMonth, isIsoDate, type IsoDate } from "@/lib/finance/dates";
import { parseMoney } from "@/lib/finance/money";
import {
  INTERVAL_UNITS,
  PAYROLL_FREQUENCIES,
  PAYROLL_FREQUENCY_LABELS,
  type PayrollFrequency,
  describeSchedule,
  nextOccurrences,
  occurrencesInRange,
  payrollSchedule,
} from "@/lib/finance/schedules";
import { INCOME_TYPE_LABELS, type IncomeFormInput, incomeFormSchema } from "@/lib/validation/setup";
import { FormError, MoneyField, SelectField, SubmitButton, TextField } from "./form-kit";
import { useActionForm } from "./use-action-form";

interface IncomeFormProps {
  accounts: ReadonlyArray<{ id: string; name: string }>;
  defaultType?: (typeof INCOME_TYPES)[number];
  onSaved?: () => void;
  /** Edit an existing source instead of adding one. */
  initial?: { id: string; values: IncomeFormInput };
}

export function IncomeForm({ accounts, defaultType = "salary", onSaved, initial }: IncomeFormProps) {
  const prefs = useAppPrefs();
  const [showGross, setShowGross] = useState(Boolean(initial?.values.grossAmount));
  const form = useForm<IncomeFormInput>({
    resolver: zodResolver(incomeFormSchema, undefined, { raw: true }),
    defaultValues: initial?.values ?? {
      name: "",
      incomeType: defaultType,
      netAmount: "",
      grossAmount: "",
      deductions: "",
      frequency: defaultType === "freelance" ? "irregular" : "monthly",
      nextExpectedDate: "",
      payDay1: "1",
      payDay2: "15",
      intervalUnit: "week",
      intervalCount: "3",
      defaultAccountId: "none",
    },
  });
  const { submit, pending, formError } = useActionForm(
    form,
    initial ? (values: IncomeFormInput) => updateIncomeSourceAction(initial.id, values) : createIncomeSourceAction,
    {
      onSuccess: () => {
        if (!initial) form.reset({ ...form.getValues(), name: "", netAmount: "", grossAmount: "", deductions: "" });
        onSaved?.();
      },
    },
  );
  const errors = form.formState.errors;
  const frequency = useWatch({ control: form.control, name: "frequency" }) as PayrollFrequency;
  const values = useWatch({ control: form.control }) as IncomeFormInput;

  return (
    <form onSubmit={submit} noValidate className="grid gap-4 sm:grid-cols-2">
      <TextField
        label="Paid by"
        placeholder={values.incomeType === "salary" ? "e.g. Infosys" : "e.g. Client name"}
        error={errors.name?.message}
        {...form.register("name")}
      />
      <Controller
        control={form.control}
        name="incomeType"
        render={({ field }) => (
          <SelectField
            label="Kind of income"
            value={field.value}
            onValueChange={field.onChange}
            options={INCOME_TYPES.map((t) => ({ value: t, label: INCOME_TYPE_LABELS[t] }))}
          />
        )}
      />
      <MoneyField
        label={frequency === "irregular" ? "Typical payment" : "Take-home per payment"}
        hint="What actually lands in your account"
        error={errors.netAmount?.message}
        {...form.register("netAmount")}
      />
      <Controller
        control={form.control}
        name="frequency"
        render={({ field }) => (
          <SelectField
            label="How often"
            value={field.value}
            onValueChange={field.onChange}
            options={PAYROLL_FREQUENCIES.map((f) => ({ value: f, label: PAYROLL_FREQUENCY_LABELS[f] }))}
          />
        )}
      />

      {frequency === "twice_monthly" ? (
        <div className="grid grid-cols-2 gap-4 sm:col-span-2">
          <TextField
            label="First pay day"
            inputMode="numeric"
            hint="Day of the month, 1–31"
            error={errors.payDay1?.message}
            {...form.register("payDay1")}
          />
          <TextField
            label="Second pay day"
            inputMode="numeric"
            hint="31 means the month's last day"
            error={errors.payDay2?.message}
            {...form.register("payDay2")}
          />
        </div>
      ) : frequency !== "irregular" ? (
        <TextField
          label="Next payment expected on"
          type="date"
          min={addDays(prefs.today, -45)}
          error={errors.nextExpectedDate?.message}
          {...form.register("nextExpectedDate")}
        />
      ) : null}

      {frequency === "custom" && (
        <div className="grid grid-cols-[1fr_1.4fr] gap-3">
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

      {accounts.length > 0 && (
        <Controller
          control={form.control}
          name="defaultAccountId"
          render={({ field }) => (
            <SelectField
              label="Usually paid into"
              optional
              value={field.value}
              onValueChange={field.onChange}
              options={[{ value: "none", label: "Not set" }, ...accounts.map((a) => ({ value: a.id, label: a.name }))]}
            />
          )}
        />
      )}

      <div className="sm:col-span-2">
        <button
          type="button"
          onClick={() => setShowGross((v) => !v)}
          aria-expanded={showGross}
          className="inline-flex items-center gap-1 text-[13px] font-medium text-muted-foreground hover:text-foreground"
        >
          <ChevronDown className={`size-4 transition-transform ${showGross ? "rotate-180" : ""}`} aria-hidden />
          Add gross pay and deductions
        </button>
        {showGross && (
          <div className="mt-3 grid gap-4 sm:grid-cols-2">
            <MoneyField label="Gross per payment" optional error={errors.grossAmount?.message} {...form.register("grossAmount")} />
            <MoneyField
              label="Deductions"
              optional
              hint="PF, tax, insurance and so on"
              error={errors.deductions?.message}
              {...form.register("deductions")}
            />
          </div>
        )}
      </div>

      <SchedulePreview frequency={frequency} values={values} today={prefs.today} currency={prefs.currency} locale={prefs.locale} />

      <div className="flex flex-col gap-3 sm:col-span-2">
        <FormError message={formError} />
        <SubmitButton pending={pending} className="self-start">
          {initial ? "Save changes" : "Add income"}
        </SubmitButton>
      </div>
    </form>
  );
}

/** Live projection of the next paydays, computed by the same schedule engine as the dashboard. */
function SchedulePreview({
  frequency,
  values,
  today,
  currency,
  locale,
}: {
  frequency: PayrollFrequency;
  values: IncomeFormInput;
  today: IsoDate;
  currency: string;
  locale: string;
}) {
  const preview = useMemo(() => {
    if (frequency === "irregular") return { kind: "irregular" as const };
    try {
      const next = values.nextExpectedDate && isIsoDate(values.nextExpectedDate) ? values.nextExpectedDate : null;
      const config =
        frequency === "twice_monthly"
          ? { payDays: [Number(values.payDay1) || 1, Number(values.payDay2) || 15] as [number, number] }
          : frequency === "custom"
            ? { interval: { unit: values.intervalUnit ?? "week", count: Math.max(1, Number(values.intervalCount) || 1) } }
            : {};
      if (frequency !== "twice_monthly" && !next) return null;
      const schedule = payrollSchedule(frequency, next, config);
      const from = next && next > today ? next : today;
      const dates = nextOccurrences(schedule, from, 4);
      const in90 = occurrencesInRange(schedule, { start: today, end: addDays(today, 89) }, next ? { notBefore: next } : {});
      const amount = parseMoney(values.netAmount ?? "", "INR", { allowZero: false });
      return {
        kind: "scheduled" as const,
        description: describeSchedule(schedule),
        dates,
        count90: in90.length,
        total90: amount.ok ? amount.minor * in90.length : null,
      };
    } catch {
      return null;
    }
  }, [
    frequency,
    values.nextExpectedDate,
    values.payDay1,
    values.payDay2,
    values.intervalUnit,
    values.intervalCount,
    values.netAmount,
    today,
  ]);

  if (!preview) return null;

  return (
    <div className="rounded-xl border border-dashed bg-muted/40 p-4 sm:col-span-2" aria-live="polite">
      <p className="flex items-center gap-2 text-[13px] font-medium">
        <CalendarClock className="size-4 text-income" aria-hidden />
        {preview.kind === "irregular" ? "No fixed schedule" : preview.description}
      </p>
      {preview.kind === "irregular" ? (
        <p className="mt-1.5 text-xs text-muted-foreground">
          Irregular income isn&apos;t projected into forecasts. It counts once you record a payment as received.
        </p>
      ) : (
        <>
          <ol className="mt-3 flex flex-wrap gap-2" aria-label="Next expected payments">
            {preview.dates.map((date) => (
              <li key={date} className="tabular rounded-md border bg-card px-2.5 py-1 text-xs font-medium">
                {formatDayMonth(date)}
              </li>
            ))}
          </ol>
          <p className="mt-2.5 text-xs text-muted-foreground">
            {preview.count90} payment{preview.count90 === 1 ? "" : "s"} expected in the next 90 days
            {preview.total90 !== null && (
              <>
                {" "}
                · about <Money minor={preview.total90} currency={currency} locale={locale} trim className="font-medium text-foreground" />
              </>
            )}
            . Expected, not counted until received.
          </p>
        </>
      )}
    </div>
  );
}
