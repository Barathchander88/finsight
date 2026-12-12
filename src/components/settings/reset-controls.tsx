"use client";

import { Loader2, RotateCcw, Smartphone } from "lucide-react";
import { useState, useTransition } from "react";
import { toast } from "sonner";
import { resetThisDeviceAction } from "@/actions/pin";
import { wipeMyDataAction } from "@/actions/profile";
import { useOptionalAppPrefs } from "@/components/layout/app-prefs";
import { PREVIEW_NOT_SAVED } from "@/components/shared/use-server-action";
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
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";

/** Clears what this browser keeps for FinSight; returns the push endpoint it removed, if any. */
async function clearThisBrowser(): Promise<string | null> {
  let endpoint: string | null = null;
  try {
    const registration = "serviceWorker" in navigator ? await navigator.serviceWorker.getRegistration() : undefined;
    const subscription = await registration?.pushManager?.getSubscription();
    if (subscription) {
      endpoint = subscription.endpoint;
      await subscription.unsubscribe();
    }
  } catch {
    // Push may be unavailable here; nothing to clear.
  }
  try {
    for (const key of Object.keys(localStorage)) if (key.startsWith("finsight:")) localStorage.removeItem(key);
  } catch {
    // Storage blocked: nothing saved to clear.
  }
  try {
    if ("caches" in window) for (const name of await caches.keys()) await caches.delete(name);
  } catch {
    // Cache storage unavailable.
  }
  return endpoint;
}

/** Settings → Your data: "Reset this phone" (local) and "Wipe my data" (permanent). */
export function ResetControls() {
  const preview = useOptionalAppPrefs()?.preview ?? false;
  const [devicePending, startDevice] = useTransition();
  const [wipePending, startWipe] = useTransition();
  const [confirm, setConfirm] = useState("");
  const [error, setError] = useState<string | null>(null);

  return (
    <>
      <div className="flex flex-col gap-3 border-t pt-6 sm:flex-row sm:items-center sm:justify-between">
        <div>
          <p className="text-sm font-medium">Reset this phone</p>
          <p className="mt-0.5 text-[13px] text-muted-foreground">
            Signs out here and clears this device&apos;s PIN, notifications, saved settings and cached files. Your records stay.
          </p>
        </div>
        <AlertDialog>
          <AlertDialogTrigger asChild>
            <Button variant="outline" className="gap-2">
              <Smartphone aria-hidden /> Reset this phone
            </Button>
          </AlertDialogTrigger>
          <AlertDialogContent>
            <AlertDialogHeader>
              <AlertDialogTitle>Reset FinSight on this phone?</AlertDialogTitle>
              <AlertDialogDescription>
                You&apos;ll be signed out here, and this phone forgets its PIN, notification setting, sound setting and cached files.
                Nothing in your account changes, and your other devices stay as they are.
              </AlertDialogDescription>
            </AlertDialogHeader>
            <AlertDialogFooter>
              <AlertDialogCancel>Cancel</AlertDialogCancel>
              <AlertDialogAction
                disabled={devicePending}
                onClick={(event) => {
                  event.preventDefault();
                  if (preview) return void toast.info(PREVIEW_NOT_SAVED);
                  startDevice(async () => {
                    const endpoint = await clearThisBrowser();
                    await resetThisDeviceAction(endpoint);
                  });
                }}
              >
                {devicePending && <Loader2 className="animate-spin" aria-hidden />}
                Reset this phone
              </AlertDialogAction>
            </AlertDialogFooter>
          </AlertDialogContent>
        </AlertDialog>
      </div>

      <div className="flex flex-col gap-3 border-t pt-6 sm:flex-row sm:items-center sm:justify-between">
        <div>
          <p className="text-sm font-medium text-destructive">Wipe my data</p>
          <p className="mt-0.5 text-[13px] text-muted-foreground">
            Deletes every record and starts setup again. You stay signed in, with your preferences and PIN.
          </p>
        </div>
        <AlertDialog onOpenChange={() => (setConfirm(""), setError(null))}>
          <AlertDialogTrigger asChild>
            <Button
              variant="outline"
              className="gap-2 border-destructive/40 text-destructive hover:bg-destructive/10 hover:text-destructive"
            >
              <RotateCcw aria-hidden /> Wipe my data
            </Button>
          </AlertDialogTrigger>
          <AlertDialogContent>
            <AlertDialogHeader>
              <AlertDialogTitle>Wipe all your FinSight data?</AlertDialogTitle>
              <AlertDialogDescription>
                Accounts, transactions, income, bills, budgets, goals, debts, investments, imports and notifications are deleted
                permanently. Categories go back to the defaults and setup starts again. Your login, preferences and PIN stay.
              </AlertDialogDescription>
            </AlertDialogHeader>
            <a href="/api/v1/me/export" download className="text-sm font-medium text-primary underline underline-offset-4">
              Download a copy first
            </a>
            <div className="grid gap-2">
              <Label htmlFor="wipe-confirm">Type RESET to confirm</Label>
              <Input id="wipe-confirm" value={confirm} onChange={(e) => setConfirm(e.target.value)} autoComplete="off" className="h-10" />
              {error && (
                <p role="alert" className="text-sm text-destructive">
                  {error}
                </p>
              )}
            </div>
            <AlertDialogFooter>
              <AlertDialogCancel>Keep my data</AlertDialogCancel>
              <AlertDialogAction
                variant="destructive"
                disabled={confirm.trim() !== "RESET" || wipePending}
                onClick={(event) => {
                  event.preventDefault();
                  if (preview) return void toast.info(PREVIEW_NOT_SAVED);
                  startWipe(async () => {
                    const result = await wipeMyDataAction(confirm);
                    if (result && !result.ok) setError(result.error);
                  });
                }}
              >
                {wipePending && <Loader2 className="animate-spin" aria-hidden />}
                Wipe everything
              </AlertDialogAction>
            </AlertDialogFooter>
          </AlertDialogContent>
        </AlertDialog>
      </div>
    </>
  );
}
