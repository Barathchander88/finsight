"use client";

import { zodResolver } from "@hookform/resolvers/zod";
import { Download, Laptop, Loader2, Moon, Sun } from "lucide-react";
import { useTheme } from "next-themes";
import { useEffect, useState, useTransition } from "react";
import { Controller, useForm } from "react-hook-form";
import { toast } from "sonner";
import {
  deleteMyAccountAction,
  signOutEverywhereAction,
  signOutOtherSessionsAction,
  updateAiPreferencesAction,
  updateNameAction,
  updatePreferencesAction,
  updateThemeAction,
} from "@/actions/profile";
import { updatePasswordAction } from "@/actions/auth";
import { updateNotificationPrefsAction } from "@/actions/preferences";
import { FormError, SelectField, SubmitButton, TextField } from "@/components/forms/form-kit";
import { useActionForm } from "@/components/forms/use-action-form";
import { PushSettings } from "@/components/notifications/push-settings";
import { ResetControls } from "@/components/settings/reset-controls";
import { PinSettings } from "@/components/settings/pin-settings";
import {
  AlertDialog,
  AlertDialogAction,
  AlertDialogCancel,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogTitle,
  AlertDialogTrigger,
} from "@/components/ui/alert-dialog";
import { Button } from "@/components/ui/button";
import { Checkbox } from "@/components/ui/checkbox";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Switch } from "@/components/ui/switch";
import type { Profile } from "@/lib/data/rows";
import { DATE_FORMATS, formatDate, monthName, type IsoDate } from "@/lib/finance/dates";
import { PERIOD_LABELS } from "@/lib/finance/periods";
import { PASSWORD_RULES, type NewPasswordInput, newPasswordSchema } from "@/lib/validation/auth";
import { SUPPORTED_CURRENCIES } from "@/lib/validation/common";
import {
  type AiPreferencesInput,
  DEFAULT_PERIOD_OPTIONS,
  NUMBER_FORMATS,
  type PreferencesInput,
  aiPreferencesSchema,
  preferencesSchema,
  profileNameSchema,
} from "@/lib/validation/profile";
import { NOTIFICATION_KINDS } from "@/lib/notifications/generate";
import { type NotificationPrefsInput, notificationPrefsFromProfile, notificationPrefsSchema } from "@/lib/validation/preferences";
import { cn } from "@/lib/utils";

const SECTIONS = [
  { id: "profile", label: "Profile" },
  { id: "preferences", label: "Preferences" },
  { id: "appearance", label: "Appearance" },
  { id: "notifications", label: "Notifications" },
  { id: "ai", label: "AI analysis" },
  { id: "data", label: "Your data" },
  { id: "app-lock", label: "App lock" },
  { id: "security", label: "Security" },
  { id: "feedback", label: "Feedback" },
] as const;

function Section({ id, title, description, children }: { id: string; title: string; description: string; children: React.ReactNode }) {
  return (
    <section id={id} aria-labelledby={`${id}-title`} className="scroll-mt-24 rounded-2xl border bg-card shadow-card">
      <div className="border-b px-5 py-4 md:px-6">
        <h2 id={`${id}-title`} className="text-[15px] font-semibold">
          {title}
        </h2>
        <p className="mt-0.5 text-[13px] text-muted-foreground">{description}</p>
      </div>
      <div className="px-5 py-5 md:px-6">{children}</div>
    </section>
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
const SAMPLE_DATE = "2026-04-01" as IsoDate;

export function SettingsView({
  profile,
  email,
  aiConfigured = false,
  feedback,
}: {
  profile: Profile;
  email: string | null;
  aiConfigured?: boolean;
  /** Settings → Feedback (rendered by the page, which loads the user's own messages). */
  feedback?: React.ReactNode;
}) {
  // Links such as /settings?section=notifications (from a bell reminder) open at that section.
  useEffect(() => {
    const id = new URLSearchParams(window.location.search).get("section");
    if (id && SECTIONS.some((s) => s.id === id)) document.getElementById(id)?.scrollIntoView({ block: "start" });
  }, []);

  return (
    <div className="grid grid-cols-[minmax(0,1fr)] gap-8 lg:grid-cols-[12rem_minmax(0,1fr)]">
      <nav aria-label="Settings sections" className="lg:sticky lg:top-24 lg:self-start">
        <ul className="flex gap-1 overflow-x-auto pb-1 lg:flex-col lg:overflow-visible">
          {SECTIONS.filter((s) => s.id !== "feedback" || feedback).map((s) => (
            <li key={s.id}>
              <a
                href={`#${s.id}`}
                className="block rounded-lg px-3 py-2 text-sm whitespace-nowrap text-muted-foreground hover:bg-muted hover:text-foreground"
              >
                {s.label}
              </a>
            </li>
          ))}
        </ul>
      </nav>
      <div className="grid max-w-3xl gap-6">
        <Section id="profile" title="Profile" description="How FinSight addresses you.">
          <ProfileForm name={profile.fullName ?? ""} email={email} />
        </Section>
        <Section id="preferences" title="Preferences" description="Currency, dates and the period your figures cover.">
          <PreferencesForm profile={profile} />
        </Section>
        <Section id="appearance" title="Appearance" description="Saved to your account and applied on every device.">
          <AppearancePicker />
        </Section>
        <Section
          id="notifications"
          title="Notifications"
          description="Choose which reminders and alerts you get, in the app and on your phone."
        >
          <NotificationsForm profile={profile} />
          <PushSettings />
        </Section>
        <Section
          id="ai"
          title="AI analysis"
          description="Optional explanations of your figures in plain language. Off unless you switch it on."
        >
          <AiForm profile={profile} aiConfigured={aiConfigured} />
        </Section>
        <Section id="data" title="Your data" description="Take a copy, reset this phone, wipe your records, or delete your account.">
          <DataControls />
        </Section>
        <PinSettings />
        <Section id="security" title="Security" description="Your password and where you're signed in.">
          <SecurityControls />
        </Section>
        {feedback && (
          <Section
            id="feedback"
            title="Feedback"
            description="Report a problem, ask a question or suggest an idea. Please don't include account numbers or amounts."
          >
            {feedback}
          </Section>
        )}
      </div>
    </div>
  );
}

function ProfileForm({ name, email }: { name: string; email: string | null }) {
  const form = useForm<{ fullName: string }>({ resolver: zodResolver(profileNameSchema), defaultValues: { fullName: name } });
  const { submit, pending, formError } = useActionForm(form, updateNameAction);
  return (
    <form onSubmit={submit} noValidate className="grid gap-4 sm:grid-cols-2">
      <div className="sm:col-span-2">
        <FormError message={formError} />
      </div>
      <TextField label="Name" autoComplete="name" error={form.formState.errors.fullName?.message} {...form.register("fullName")} />
      <TextField label="Email" value={email ?? ""} readOnly disabled hint="Your sign-in email" />
      <div className="sm:col-span-2">
        <SubmitButton pending={pending}>Save profile</SubmitButton>
      </div>
    </form>
  );
}

function PreferencesForm({ profile }: { profile: Profile }) {
  const form = useForm<PreferencesInput>({
    resolver: zodResolver(preferencesSchema, undefined, { raw: true }),
    defaultValues: {
      currency: profile.defaultCurrency,
      timezone: profile.timezone,
      dateFormat: profile.dateFormat,
      numberFormat: profile.numberFormat,
      defaultPeriod: profile.defaultPeriod,
      fiscalYearStartMonth: profile.fiscalYearStartMonth,
    },
  });
  const { submit, pending, formError } = useActionForm(form, updatePreferencesAction);
  const errors = form.formState.errors;
  const timezones = TIMEZONES.includes(profile.timezone) ? TIMEZONES : [profile.timezone, ...TIMEZONES];

  const select = (name: keyof PreferencesInput, label: string, options: Array<{ value: string; label: string }>, hint?: string) => (
    <Controller
      control={form.control}
      name={name}
      render={({ field }) => (
        <SelectField
          label={label}
          hint={hint}
          value={String(field.value)}
          onValueChange={(v) => field.onChange(name === "fiscalYearStartMonth" ? Number(v) : v)}
          options={options}
          error={errors[name]?.message}
        />
      )}
    />
  );

  return (
    <form onSubmit={submit} noValidate className="grid gap-4 sm:grid-cols-2">
      <div className="sm:col-span-2">
        <FormError message={formError} />
      </div>
      {select(
        "currency",
        "Main currency",
        SUPPORTED_CURRENCIES.map((c) => ({ value: c.code, label: `${c.code} · ${c.label}` })),
        "Accounts in other currencies are left out of net worth until exchange rates are supported",
      )}
      {select(
        "timezone",
        "Timezone",
        timezones.map((tz) => ({ value: tz, label: tz.replace("_", " ") })),
      )}
      {select(
        "dateFormat",
        "Date format",
        DATE_FORMATS.map((f) => ({ value: f, label: `${formatDate(SAMPLE_DATE, f)} (${f})` })),
      )}
      {select(
        "numberFormat",
        "Number format",
        NUMBER_FORMATS.map((f) => ({ value: f.value, label: f.label })),
      )}
      {select(
        "defaultPeriod",
        "Show figures for",
        DEFAULT_PERIOD_OPTIONS.map((p) => ({ value: p, label: PERIOD_LABELS[p] })),
      )}
      {select(
        "fiscalYearStartMonth",
        "Financial year starts in",
        Array.from({ length: 12 }, (_, i) => ({ value: String(i + 1), label: monthName(i + 1) })),
      )}
      <div className="sm:col-span-2">
        <SubmitButton pending={pending}>Save preferences</SubmitButton>
      </div>
    </form>
  );
}

function AppearancePicker() {
  const { theme, setTheme } = useTheme();
  const [, startTransition] = useTransition();
  const options = [
    { value: "light", label: "Light", icon: Sun },
    { value: "dark", label: "Dark", icon: Moon },
    { value: "system", label: "Match my device", icon: Laptop },
  ] as const;

  return (
    <div role="radiogroup" aria-label="Theme" className="grid gap-2 sm:grid-cols-3">
      {options.map(({ value, label, icon: Icon }) => {
        const checked = (theme ?? "system") === value;
        return (
          <button
            key={value}
            type="button"
            role="radio"
            aria-checked={checked}
            onClick={() => {
              setTheme(value);
              startTransition(async () => {
                const result = await updateThemeAction(value);
                if (!result.ok) toast.error(result.error);
              });
            }}
            className={cn(
              "flex items-center gap-3 rounded-xl border px-4 py-3 text-left text-sm font-medium transition-colors",
              checked ? "border-primary bg-primary/5 ring-1 ring-primary dark:border-foreground dark:ring-foreground" : "hover:bg-muted",
            )}
          >
            <Icon className="size-4 text-muted-foreground" aria-hidden />
            {label}
          </button>
        );
      })}
    </div>
  );
}

function NotificationsForm({ profile }: { profile: Profile }) {
  const form = useForm<NotificationPrefsInput>({
    resolver: zodResolver(notificationPrefsSchema),
    defaultValues: notificationPrefsFromProfile(profile.notificationPrefs),
  });
  const { submit, pending, formError } = useActionForm(form, updateNotificationPrefsAction);

  return (
    <form onSubmit={submit} noValidate className="grid gap-5">
      <FormError message={formError} />
      <ul className="divide-y divide-rule">
        {NOTIFICATION_KINDS.map((k) => (
          <li key={k.kind} className="py-3 first:pt-0">
            <Controller
              control={form.control}
              name={k.kind}
              render={({ field }) => (
                <div className="flex items-center justify-between gap-4">
                  <Label htmlFor={`notify-${k.kind}`} className="flex flex-col items-start gap-0.5">
                    <span className="text-sm font-medium">{k.label}</span>
                    <span className="text-xs font-normal text-muted-foreground">{k.description}</span>
                  </Label>
                  <Switch id={`notify-${k.kind}`} checked={field.value} onCheckedChange={field.onChange} />
                </div>
              )}
            />
          </li>
        ))}
      </ul>
      <div>
        <SubmitButton pending={pending}>Save notification settings</SubmitButton>
      </div>
    </form>
  );
}

function AiForm({ profile, aiConfigured }: { profile: Profile; aiConfigured: boolean }) {
  const form = useForm<AiPreferencesInput>({
    resolver: zodResolver(aiPreferencesSchema),
    defaultValues: {
      enabled: profile.aiEnabled,
      consent: profile.aiDataConsentAt !== null,
      provider: "anthropic",
      retention: profile.aiRetention,
    },
  });
  const { submit, pending, formError } = useActionForm(form, updateAiPreferencesAction);
  const errors = form.formState.errors;

  return (
    <form onSubmit={submit} noValidate className="grid gap-5">
      <FormError message={formError} />
      <div className="grid gap-2 rounded-xl bg-muted px-4 py-3 text-[13px] leading-relaxed text-muted-foreground">
        <p>
          <span className="font-medium text-foreground">Ask FinSight</span> answers from fixed rules over your own records on
          FinSight&apos;s server and needs none of this. The optional AI provider is only for questions those rules don&apos;t cover.
        </p>
        <p>
          <span className="font-medium text-foreground">What is sent:</span> only figures FinSight has already calculated: this month&apos;s
          and last month&apos;s totals, spending by category, budgets, upcoming bills and pay, goals, debts, cash and the 30-day forecast.
        </p>
        <p>
          <span className="font-medium text-foreground">Never sent:</span> transaction descriptions, notes, tags or references, account
          numbers, bank names or your email. Ask FinSight can&apos;t change your records.
        </p>
        <p>
          <span className="font-medium text-foreground">Provider:</span> Anthropic (Claude).{" "}
          {aiConfigured
            ? "This server is connected, so questions FinSight's rules can't answer are sent once you agree below."
            : "This server has no AI key connected, so nothing is sent anywhere: Ask FinSight answers from fixed rules only."}
        </p>
      </div>
      <Controller
        control={form.control}
        name="enabled"
        render={({ field }) => (
          <div className="flex items-center justify-between gap-4">
            <Label htmlFor="ai-enabled" className="flex flex-col items-start gap-0.5">
              <span className="text-sm font-medium">Use AI analysis</span>
              <span className="text-xs font-normal text-muted-foreground">Explanations and questions about your figures</span>
            </Label>
            <Switch id="ai-enabled" checked={field.value} onCheckedChange={field.onChange} />
          </div>
        )}
      />
      <Controller
        control={form.control}
        name="consent"
        render={({ field }) => (
          <div className="grid gap-1">
            <div className="flex items-start gap-3">
              <Checkbox id="ai-consent" checked={field.value} onCheckedChange={(v) => field.onChange(v === true)} className="mt-0.5" />
              <Label htmlFor="ai-consent" className="text-sm leading-relaxed font-normal">
                I agree to send summarised figures (totals, category amounts and balances) to the AI provider to answer my questions.
              </Label>
            </div>
            {errors.consent?.message && (
              <p role="alert" className="pl-7 text-xs text-destructive">
                {errors.consent.message}
              </p>
            )}
          </div>
        )}
      />
      <div className="grid gap-4 sm:grid-cols-2">
        <Controller
          control={form.control}
          name="retention"
          render={({ field }) => (
            <SelectField
              label="Keep AI conversations"
              value={field.value}
              onValueChange={field.onChange}
              options={[
                { value: "none", label: "Don't keep them" },
                { value: "30_days", label: "For 30 days" },
                { value: "90_days", label: "For 90 days" },
                { value: "until_deleted", label: "Until I delete them" },
              ]}
            />
          )}
        />
      </div>
      <div>
        <SubmitButton pending={pending}>Save AI preferences</SubmitButton>
      </div>
    </form>
  );
}

function DataControls() {
  const [confirm, setConfirm] = useState("");
  const [pending, startTransition] = useTransition();
  const [error, setError] = useState<string | null>(null);

  return (
    <div className="grid gap-6">
      <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
        <div>
          <p className="text-sm font-medium">Export your data</p>
          <p className="mt-0.5 text-[13px] text-muted-foreground">
            A JSON file with your profile, accounts, transactions, income, commitments and goals.
          </p>
        </div>
        <Button variant="outline" asChild>
          <a href="/api/v1/me/export" download>
            <Download aria-hidden /> Download
          </a>
        </Button>
      </div>
      <ResetControls />
      <div className="flex flex-col gap-3 border-t pt-6 sm:flex-row sm:items-center sm:justify-between">
        <div>
          <p className="text-sm font-medium text-destructive">Delete your account</p>
          <p className="mt-0.5 text-[13px] text-muted-foreground">
            Permanently removes your account and every record in it. This can&apos;t be undone.
          </p>
        </div>
        <AlertDialog onOpenChange={() => (setConfirm(""), setError(null))}>
          <AlertDialogTrigger asChild>
            <Button variant="destructive">Delete account</Button>
          </AlertDialogTrigger>
          <AlertDialogContent>
            <AlertDialogHeader>
              <AlertDialogTitle>Delete your FinSight account?</AlertDialogTitle>
              <AlertDialogDescription>
                Your accounts, transactions, income, commitments, goals and settings are deleted permanently. Download a copy first if you
                might need it.
              </AlertDialogDescription>
            </AlertDialogHeader>
            <div className="grid gap-2">
              <Label htmlFor="delete-confirm">Type DELETE to confirm</Label>
              <Input id="delete-confirm" value={confirm} onChange={(e) => setConfirm(e.target.value)} autoComplete="off" className="h-10" />
              {error && (
                <p role="alert" className="text-sm text-destructive">
                  {error}
                </p>
              )}
            </div>
            <AlertDialogFooter>
              <AlertDialogCancel>Keep my account</AlertDialogCancel>
              <AlertDialogAction
                variant="destructive"
                disabled={confirm.trim() !== "DELETE" || pending}
                onClick={(event) => {
                  event.preventDefault();
                  startTransition(async () => {
                    const result = await deleteMyAccountAction(confirm);
                    if (result && !result.ok) setError(result.error);
                  });
                }}
              >
                {pending && <Loader2 className="animate-spin" aria-hidden />}
                Delete permanently
              </AlertDialogAction>
            </AlertDialogFooter>
          </AlertDialogContent>
        </AlertDialog>
      </div>
    </div>
  );
}

function SecurityControls() {
  const form = useForm<NewPasswordInput>({
    resolver: zodResolver(newPasswordSchema, undefined, { raw: true }),
    defaultValues: { password: "", confirm: "" },
  });
  const { submit, pending, formError } = useActionForm(form, updatePasswordAction, {
    onSuccess: () => form.reset({ password: "", confirm: "" }),
  });
  const [sessionsPending, startTransition] = useTransition();
  const errors = form.formState.errors;

  return (
    <div className="grid gap-6">
      <form onSubmit={submit} noValidate className="grid gap-4 sm:grid-cols-2">
        <p className="text-sm font-medium sm:col-span-2">Change password</p>
        <div className="sm:col-span-2">
          <FormError message={formError} />
        </div>
        <TextField
          label="New password"
          type="password"
          autoComplete="new-password"
          error={errors.password?.message}
          {...form.register("password")}
        />
        <TextField
          label="Type it again"
          type="password"
          autoComplete="new-password"
          error={errors.confirm?.message}
          {...form.register("confirm")}
        />
        <p className="text-xs text-muted-foreground sm:col-span-2">{PASSWORD_RULES.map((r) => r.label).join(" · ")}</p>
        <div className="sm:col-span-2">
          <SubmitButton pending={pending}>Update password</SubmitButton>
        </div>
      </form>
      <div className="flex flex-col gap-3 border-t pt-6 sm:flex-row sm:items-center sm:justify-between">
        <div>
          <p className="text-sm font-medium">Signed-in devices</p>
          <p className="mt-0.5 text-[13px] text-muted-foreground">Sign out of FinSight on other browsers and phones, or everywhere.</p>
        </div>
        <div className="flex flex-wrap gap-2">
          <Button
            variant="outline"
            disabled={sessionsPending}
            onClick={() =>
              startTransition(async () => {
                const result = await signOutOtherSessionsAction();
                if (result.ok) toast.success(result.message ?? "Done");
                else toast.error(result.error);
              })
            }
          >
            Sign out other devices
          </Button>
          <Button variant="ghost" onClick={() => startTransition(() => signOutEverywhereAction())}>
            Sign out everywhere
          </Button>
        </div>
      </div>
    </div>
  );
}
