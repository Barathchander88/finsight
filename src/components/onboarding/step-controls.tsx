"use client";

import { zodResolver } from "@hookform/resolvers/zod";
import { ArrowLeft, ArrowRight, Loader2, Trash2 } from "lucide-react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useTransition } from "react";
import { Controller, useForm } from "react-hook-form";
import { toast } from "sonner";
import { completeOnboardingAction, goToOnboardingStepAction, saveProfileBasicsAction } from "@/actions/profile";
import { deleteAccountRecordAction, deleteCommitmentAction, deleteGoalAction, deleteIncomeSourceAction } from "@/actions/setup";
import { FormError, SelectField, SubmitButton, TextField } from "@/components/forms/form-kit";
import { useActionForm } from "@/components/forms/use-action-form";
import { Button } from "@/components/ui/button";
import { monthName } from "@/lib/finance/dates";
import { PERIOD_LABELS } from "@/lib/finance/periods";
import { SUPPORTED_CURRENCIES } from "@/lib/validation/common";
import { DEFAULT_PERIOD_OPTIONS, type ProfileBasicsInput, profileBasicsSchema } from "@/lib/validation/profile";

/** Moves between steps. Saves progress on the server; the preview just navigates. */
export function StepButton({
  step,
  preview,
  direction = "forward",
  variant,
  children,
}: {
  step: number;
  preview: boolean;
  direction?: "forward" | "back";
  variant?: "default" | "outline" | "ghost";
  children: React.ReactNode;
}) {
  const [pending, startTransition] = useTransition();
  const icon =
    direction === "back" ? (
      <ArrowLeft aria-hidden />
    ) : pending ? (
      <Loader2 className="animate-spin" aria-hidden />
    ) : (
      <ArrowRight aria-hidden />
    );

  // Going back only changes the view; going forward saves progress.
  if (preview || direction === "back") {
    return (
      <Button variant={variant ?? (direction === "back" ? "ghost" : "default")} size="lg" asChild>
        <Link href={`${preview ? "/preview/onboarding" : "/onboarding"}?step=${step}`}>
          {direction === "back" && icon}
          {children}
          {direction === "forward" && icon}
        </Link>
      </Button>
    );
  }

  return (
    <Button
      variant={variant ?? "default"}
      size="lg"
      disabled={pending}
      onClick={() =>
        startTransition(async () => {
          await goToOnboardingStepAction(step);
        })
      }
    >
      {children}
      {icon}
    </Button>
  );
}

export function FinishButton({ preview }: { preview: boolean }) {
  const [pending, startTransition] = useTransition();
  if (preview) {
    return (
      <Button size="lg" asChild>
        <Link href="/preview?welcome=1">
          Go to my overview <ArrowRight aria-hidden />
        </Link>
      </Button>
    );
  }
  return (
    <Button size="lg" disabled={pending} onClick={() => startTransition(() => completeOnboardingAction())}>
      Go to my overview {pending ? <Loader2 className="animate-spin" aria-hidden /> : <ArrowRight aria-hidden />}
    </Button>
  );
}

const TIMEZONES = [
  "Asia/Kolkata",
  "Asia/Dubai",
  "Asia/Singapore",
  "Europe/London",
  "America/New_York",
  "America/Los_Angeles",
  "Australia/Sydney",
];

export function ProfileStepForm({ defaults, preview }: { defaults: ProfileBasicsInput; preview: boolean }) {
  const router = useRouter();
  const form = useForm<ProfileBasicsInput>({
    resolver: zodResolver(profileBasicsSchema, undefined, { raw: true }),
    defaultValues: defaults,
  });
  const { submit, pending, formError } = useActionForm(
    form,
    async (values) => {
      if (preview) {
        router.push("/preview/onboarding?step=3");
        return { ok: true as const };
      }
      return saveProfileBasicsAction(values);
    },
    // The preview branch above navigates instead of saving.
    { successToast: false, previewSafe: true },
  );
  const errors = form.formState.errors;
  const timezones = TIMEZONES.includes(String(defaults.timezone)) ? TIMEZONES : [String(defaults.timezone), ...TIMEZONES];

  return (
    <form onSubmit={submit} noValidate className="grid gap-5 sm:grid-cols-2">
      <div className="sm:col-span-2">
        <FormError message={formError} />
      </div>
      <TextField
        label="Your name"
        autoComplete="name"
        error={errors.fullName?.message}
        wrapperClassName="sm:col-span-2"
        {...form.register("fullName")}
      />
      <Controller
        control={form.control}
        name="currency"
        render={({ field }) => (
          <SelectField
            label="Main currency"
            hint="Figures and net worth are shown in this currency"
            value={String(field.value)}
            onValueChange={field.onChange}
            options={SUPPORTED_CURRENCIES.map((c) => ({ value: c.code, label: `${c.code} · ${c.label}` }))}
            error={errors.currency?.message}
          />
        )}
      />
      <Controller
        control={form.control}
        name="timezone"
        render={({ field }) => (
          <SelectField
            label="Timezone"
            hint="Decides what “today” and “this month” mean"
            value={String(field.value)}
            onValueChange={field.onChange}
            options={timezones.map((tz) => ({ value: tz, label: tz.replace("_", " ") }))}
            error={errors.timezone?.message}
          />
        )}
      />
      <Controller
        control={form.control}
        name="defaultPeriod"
        render={({ field }) => (
          <SelectField
            label="Show figures for"
            value={String(field.value)}
            onValueChange={field.onChange}
            options={DEFAULT_PERIOD_OPTIONS.map((p) => ({ value: p, label: PERIOD_LABELS[p] }))}
            error={errors.defaultPeriod?.message}
          />
        )}
      />
      <Controller
        control={form.control}
        name="fiscalYearStartMonth"
        render={({ field }) => (
          <SelectField
            label="Financial year starts in"
            hint="India's runs April to March"
            value={String(field.value)}
            onValueChange={(v) => field.onChange(Number(v))}
            options={Array.from({ length: 12 }, (_, i) => ({ value: String(i + 1), label: monthName(i + 1) }))}
            error={errors.fiscalYearStartMonth?.message}
          />
        )}
      />
      <div className="flex justify-end sm:col-span-2">
        <SubmitButton pending={pending} size="lg">
          Save and continue <ArrowRight aria-hidden />
        </SubmitButton>
      </div>
    </form>
  );
}

const DELETE_ACTIONS = {
  account: deleteAccountRecordAction,
  income: deleteIncomeSourceAction,
  commitment: deleteCommitmentAction,
  goal: deleteGoalAction,
} as const;

export function RemoveButton({
  kind,
  id,
  name,
  preview,
}: {
  kind: keyof typeof DELETE_ACTIONS;
  id: string;
  name: string;
  preview: boolean;
}) {
  const [pending, startTransition] = useTransition();
  const router = useRouter();
  return (
    <Button
      type="button"
      variant="ghost"
      size="icon"
      className="size-8 text-muted-foreground hover:text-destructive"
      aria-label={`Remove ${name}`}
      disabled={pending}
      onClick={() =>
        startTransition(async () => {
          if (preview) {
            toast.info("The preview doesn't save changes.");
            return;
          }
          const result = await DELETE_ACTIONS[kind](id);
          if (result.ok) {
            toast.success(result.message ?? "Removed");
            router.refresh();
          } else toast.error(result.error);
        })
      }
    >
      {pending ? <Loader2 className="animate-spin" aria-hidden /> : <Trash2 aria-hidden />}
    </Button>
  );
}
