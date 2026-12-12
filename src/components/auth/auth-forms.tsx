"use client";

import { zodResolver } from "@hookform/resolvers/zod";
import { Check, Eye, EyeOff, X } from "lucide-react";
import Link from "next/link";
import { useRouter, useSearchParams } from "next/navigation";
import { useState, useTransition } from "react";
import { useForm, useWatch } from "react-hook-form";
import { toast } from "sonner";
import { requestPasswordResetAction, resendConfirmationAction, signInAction, signUpAction, updatePasswordAction } from "@/actions/auth";
import { FormError, SubmitButton, TextField } from "@/components/forms/form-kit";
import { useActionForm } from "@/components/forms/use-action-form";
import { Button } from "@/components/ui/button";
import {
  type ForgotPasswordInput,
  type NewPasswordInput,
  PASSWORD_RULES,
  type SignInInput,
  type SignUpInput,
  forgotPasswordSchema,
  newPasswordSchema,
  signInSchema,
  signUpSchema,
} from "@/lib/validation/auth";
import { cn } from "@/lib/utils";

const LINK_ERRORS: Record<string, string> = {
  link: "That link has expired or was already used. Sign in, or request a new link.",
  session: "Your session ended. Sign in again to continue.",
  "pin-locked": "Too many wrong PINs, so FinSight signed you out on this phone. Sign in, then set a new PIN in Settings.",
  "pin-reset": "You're signed out so you can reset your PIN. Sign in, then set a new PIN in Settings.",
  "device-reset": "This phone has been reset: its PIN, notifications and saved settings are cleared. Your records are untouched. Sign in to continue.",
};

export function AuthHeading({ title, description }: { title: string; description?: React.ReactNode }) {
  return (
    <div className="mb-7">
      <h1 className="font-heading text-[1.9rem] leading-tight font-semibold tracking-[-0.015em]">{title}</h1>
      {description && <p className="mt-2 text-sm text-muted-foreground">{description}</p>}
    </div>
  );
}

function PasswordInput({ label, error, autoComplete, hint, ...props }: React.ComponentProps<typeof TextField> & { label: string }) {
  const [visible, setVisible] = useState(false);
  return (
    <div className="relative">
      <TextField
        label={label}
        error={error}
        hint={hint}
        type={visible ? "text" : "password"}
        autoComplete={autoComplete}
        className="pr-11"
        {...props}
      />
      <button
        type="button"
        onClick={() => setVisible((v) => !v)}
        className="absolute top-[1.85rem] right-1.5 grid size-8 place-items-center rounded-md text-muted-foreground hover:bg-muted hover:text-foreground"
        aria-label={visible ? "Hide password" : "Show password"}
        aria-pressed={visible}
      >
        {visible ? <EyeOff className="size-4" aria-hidden /> : <Eye className="size-4" aria-hidden />}
      </button>
    </div>
  );
}

function PasswordChecklist({ value }: { value: string }) {
  return (
    <ul className="grid grid-cols-2 gap-x-3 gap-y-1 text-xs" aria-label="Password requirements">
      {PASSWORD_RULES.map((rule) => {
        const ok = rule.test(value);
        return (
          <li key={rule.id} className={cn("flex items-center gap-1.5", ok ? "text-income" : "text-muted-foreground")}>
            {ok ? <Check className="size-3.5" aria-hidden /> : <X className="size-3.5 opacity-60" aria-hidden />}
            {rule.label}
            <span className="sr-only">{ok ? "(met)" : "(not yet)"}</span>
          </li>
        );
      })}
    </ul>
  );
}

export function SignInForm() {
  const params = useSearchParams();
  const next = params.get("next") ?? undefined;
  const linkError = LINK_ERRORS[params.get("error") ?? ""] ?? null;
  const form = useForm<SignInInput>({
    resolver: zodResolver(signInSchema, undefined, { raw: true }),
    defaultValues: { email: "", password: "" },
  });
  const { submit, pending, formError } = useActionForm(form, (values) => signInAction(values, next), { successToast: false });
  const errors = form.formState.errors;

  return (
    <form onSubmit={submit} noValidate className="grid gap-4">
      <FormError message={formError ?? linkError} />
      <TextField
        label="Email"
        type="email"
        autoComplete="email"
        inputMode="email"
        error={errors.email?.message}
        {...form.register("email")}
      />
      <PasswordInput label="Password" autoComplete="current-password" error={errors.password?.message} {...form.register("password")} />
      <div className="-mt-1 text-right">
        <Link href="/forgot-password" className="text-sm font-medium text-primary underline-offset-4 hover:underline dark:text-foreground">
          Forgot password?
        </Link>
      </div>
      <SubmitButton pending={pending} className="h-11">
        Sign in
      </SubmitButton>
      <p className="text-center text-sm text-muted-foreground">
        New to FinSight?{" "}
        <Link href="/sign-up" className="font-medium text-foreground underline underline-offset-4">
          Create an account
        </Link>
      </p>
    </form>
  );
}

export function SignUpForm() {
  const form = useForm<SignUpInput>({
    resolver: zodResolver(signUpSchema, undefined, { raw: true }),
    defaultValues: { fullName: "", email: "", password: "" },
  });
  const { submit, pending, formError } = useActionForm(form, signUpAction, { successToast: false });
  const errors = form.formState.errors;
  const password = useWatch({ control: form.control, name: "password" }) ?? "";

  return (
    <form onSubmit={submit} noValidate className="grid gap-4">
      <FormError message={formError} />
      <TextField
        label="What should we call you?"
        autoComplete="name"
        placeholder="e.g. Priya Sharma"
        error={errors.fullName?.message}
        {...form.register("fullName")}
      />
      <TextField
        label="Email"
        type="email"
        autoComplete="email"
        inputMode="email"
        error={errors.email?.message}
        {...form.register("email")}
      />
      <PasswordInput label="Password" autoComplete="new-password" error={errors.password?.message} {...form.register("password")} />
      <PasswordChecklist value={password} />
      <SubmitButton pending={pending} className="mt-1 h-11">
        Create account
      </SubmitButton>
      <p className="text-center text-sm text-muted-foreground">
        Already have an account?{" "}
        <Link href="/sign-in" className="font-medium text-foreground underline underline-offset-4">
          Sign in
        </Link>
      </p>
    </form>
  );
}

export function ForgotPasswordForm() {
  const [sent, setSent] = useState<string | null>(null);
  const form = useForm<ForgotPasswordInput>({
    resolver: zodResolver(forgotPasswordSchema, undefined, { raw: true }),
    defaultValues: { email: "" },
  });
  const { submit, pending, formError } = useActionForm(form, requestPasswordResetAction, {
    successToast: false,
    onSuccess: (result) => setSent(result.message ?? "Check your email."),
  });

  if (sent) {
    return (
      <div role="status" className="rounded-xl border bg-card p-5 text-sm shadow-card">
        <p className="font-medium">Check your email</p>
        <p className="mt-1 text-muted-foreground">{sent}</p>
        <Button variant="outline" className="mt-4 w-full" asChild>
          <Link href="/sign-in">Back to sign in</Link>
        </Button>
      </div>
    );
  }

  return (
    <form onSubmit={submit} noValidate className="grid gap-4">
      <FormError message={formError} />
      <TextField
        label="Email"
        type="email"
        autoComplete="email"
        inputMode="email"
        error={form.formState.errors.email?.message}
        {...form.register("email")}
      />
      <SubmitButton pending={pending} className="h-11">
        Send reset link
      </SubmitButton>
      <Link href="/sign-in" className="text-center text-sm font-medium underline-offset-4 hover:underline">
        Back to sign in
      </Link>
    </form>
  );
}

export function ResetPasswordForm() {
  const router = useRouter();
  const form = useForm<NewPasswordInput>({
    resolver: zodResolver(newPasswordSchema, undefined, { raw: true }),
    defaultValues: { password: "", confirm: "" },
  });
  const { submit, pending, formError } = useActionForm(form, updatePasswordAction, {
    onSuccess: () => router.push("/overview"),
  });
  const errors = form.formState.errors;
  const password = useWatch({ control: form.control, name: "password" }) ?? "";

  return (
    <form onSubmit={submit} noValidate className="grid gap-4">
      <FormError message={formError} />
      <PasswordInput label="New password" autoComplete="new-password" error={errors.password?.message} {...form.register("password")} />
      <PasswordChecklist value={password} />
      <PasswordInput label="Type it again" autoComplete="new-password" error={errors.confirm?.message} {...form.register("confirm")} />
      <SubmitButton pending={pending} className="mt-1 h-11">
        Save new password
      </SubmitButton>
    </form>
  );
}

export function CheckEmailNotice() {
  const email = useSearchParams().get("email");
  const [pending, startTransition] = useTransition();

  const resend = () =>
    startTransition(async () => {
      if (!email) return;
      const result = await resendConfirmationAction(email);
      if (result.ok) toast.success(result.message ?? "Sent");
      else toast.error(result.error);
    });

  return (
    <div className="grid gap-4 text-sm">
      <p>
        We sent a confirmation link to {email ? <span className="font-semibold">{email}</span> : "your email address"}. Open it on this
        device to finish creating your account. The link expires in 24 hours.
      </p>
      <p className="text-muted-foreground">Nothing there? Check your spam folder, or send it again.</p>
      <div className="flex flex-wrap gap-2">
        {email && (
          <Button variant="outline" onClick={resend} disabled={pending}>
            {pending ? "Sending…" : "Send it again"}
          </Button>
        )}
        <Button variant="ghost" asChild>
          <Link href="/sign-in">Back to sign in</Link>
        </Button>
      </div>
    </div>
  );
}

export function AuthFormSkeleton() {
  return (
    <div className="grid gap-4" aria-hidden>
      {[0, 1, 2].map((i) => (
        <div key={i} className="h-16 animate-pulse rounded-lg bg-muted" />
      ))}
    </div>
  );
}
