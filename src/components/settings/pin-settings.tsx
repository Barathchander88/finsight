"use client";

import { zodResolver } from "@hookform/resolvers/zod";
import { Loader2, LockKeyhole, ShieldCheck } from "lucide-react";
import { useEffect, useState } from "react";
import { useForm } from "react-hook-form";
import { pinStatusAction, type PinStatus, removePinAction, setPinAction } from "@/actions/pin";
import { FormError, SubmitButton, TextField } from "@/components/forms/form-kit";
import { useActionForm } from "@/components/forms/use-action-form";
import { AndroidAppLink } from "@/components/pwa/android-app-link";
import { InstallAppButton } from "@/components/pwa/install-app-button";
import { ConfirmAction } from "@/components/shared/confirm-action";
import { useAppHref } from "@/components/shared/use-app-href";
import { useServerAction } from "@/components/shared/use-server-action";
import { Button } from "@/components/ui/button";
import { formatDate, type IsoDate } from "@/lib/finance/dates";
import { type PinSetupInput, pinSetupSchema } from "@/lib/validation/pin";

/**
 * Settings → "App lock and install": a 4-digit PIN for this phone (sign in once,
 * then the PIN opens FinSight) and the install button.
 */
export function PinSettings() {
  const preview = useAppHref()("/x").startsWith("/preview");
  const [status, setStatus] = useState<PinStatus | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [editing, setEditing] = useState(false);
  const [confirmRemove, setConfirmRemove] = useState(false);

  const load = () => {
    void pinStatusAction().then((r) => {
      if (r.ok && r.data) setStatus(r.data);
      else setError(r.ok ? null : r.error);
    });
  };
  useEffect(() => {
    if (!preview) load();
  }, [preview]);

  const remove = useServerAction(removePinAction, {
    onSuccess: () => {
      setConfirmRemove(false);
      load();
    },
  });

  return (
    <section id="app-lock" aria-labelledby="app-lock-title" className="scroll-mt-24 rounded-2xl border bg-card shadow-card">
      <div className="border-b px-5 py-4 md:px-6">
        <h2 id="app-lock-title" className="text-[15px] font-semibold">
          App lock and install
        </h2>
        <p className="mt-0.5 text-[13px] text-muted-foreground">
          Sign in once on your phone, then open FinSight with a 4-digit PIN. Five wrong tries sign you out.
        </p>
      </div>
      <div className="grid gap-5 px-5 py-5 md:px-6">
        {preview ? (
          <p className="text-sm text-muted-foreground">
            The app lock works once you&apos;re signed in. The preview has no account to lock.
          </p>
        ) : error ? (
          <p className="text-sm text-destructive">{error}</p>
        ) : status === null ? (
          <Loader2 className="size-5 animate-spin text-muted-foreground" aria-label="Loading" />
        ) : !status.supported ? (
          <p className="text-sm text-muted-foreground">
            The app lock isn&apos;t switched on for this FinSight server yet (its database update hasn&apos;t been applied).
          </p>
        ) : editing || !status.enabled ? (
          <div className="grid gap-3">
            {status.locked && !editing && (
              <p className="flex items-start gap-2 rounded-lg bg-destructive/10 px-3 py-2 text-sm text-destructive">
                <LockKeyhole className="mt-0.5 size-4 shrink-0" aria-hidden />
                Your PIN was locked after 5 wrong tries. Set a new one to turn the app lock back on.
              </p>
            )}
            <PinForm
              submitLabel={status.enabled ? "Change PIN" : "Set PIN"}
              onDone={() => {
                setEditing(false);
                load();
              }}
              onCancel={status.enabled ? () => setEditing(false) : undefined}
            />
          </div>
        ) : (
          <div className="flex flex-wrap items-center justify-between gap-3">
            <p className="flex items-center gap-2 text-sm">
              <ShieldCheck className="size-4 text-income" aria-hidden />
              On for this phone
              {status.lastUsedAt && (
                <span className="text-muted-foreground">· last unlocked {formatDate(status.lastUsedAt.slice(0, 10) as IsoDate)}</span>
              )}
            </p>
            <div className="flex gap-2">
              <Button type="button" variant="outline" onClick={() => setEditing(true)}>
                Change PIN
              </Button>
              <Button type="button" variant="ghost" onClick={() => setConfirmRemove(true)}>
                Turn off
              </Button>
            </div>
          </div>
        )}
        <div className="border-t pt-5">
          <p className="mb-2 text-sm font-medium">Install on this device</p>
          <p className="mb-3 text-[13px] text-muted-foreground">
            Adds FinSight to your home screen. It opens full screen, straight to the spend screen. On Android you can also download the app
            itself.
          </p>
          <InstallAppButton />
          <AndroidAppLink className="mt-4" />
        </div>
      </div>
      <ConfirmAction
        open={confirmRemove}
        onOpenChange={setConfirmRemove}
        title="Turn off the app lock?"
        confirmLabel={remove.pending ? "Turning off…" : "Turn off"}
        onConfirm={() => void remove.run()}
      >
        Anyone holding this phone could open FinSight without a PIN while you&apos;re signed in.
      </ConfirmAction>
    </section>
  );
}

function PinForm({ submitLabel, onDone, onCancel }: { submitLabel: string; onDone: () => void; onCancel?: () => void }) {
  const form = useForm<PinSetupInput>({
    resolver: zodResolver(pinSetupSchema),
    defaultValues: { pin: "", confirm: "" },
  });
  const { submit, pending, formError } = useActionForm(form, setPinAction, {
    onSuccess: () => {
      form.reset();
      onDone();
    },
  });
  const errors = form.formState.errors;
  const pinInput = { type: "password", inputMode: "numeric" as const, autoComplete: "off", maxLength: 4, pattern: "[0-9]*" };
  return (
    <form onSubmit={submit} noValidate className="grid gap-4 sm:grid-cols-2">
      <TextField label="New PIN" placeholder="4 digits" {...pinInput} error={errors.pin?.message} {...form.register("pin")} />
      <TextField label="Type it again" placeholder="4 digits" {...pinInput} error={errors.confirm?.message} {...form.register("confirm")} />
      <p className="text-[13px] text-muted-foreground sm:col-span-2">
        Avoid easy PINs like 1234 or 1111. The PIN works only on this phone.
      </p>
      <FormError message={formError} />
      <div className="flex gap-2 sm:col-span-2">
        <SubmitButton pending={pending}>{submitLabel}</SubmitButton>
        {onCancel && (
          <Button type="button" variant="ghost" onClick={onCancel}>
            Cancel
          </Button>
        )}
      </div>
    </form>
  );
}
