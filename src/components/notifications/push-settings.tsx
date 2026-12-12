"use client";

import { BellOff, BellRing, Loader2, Send } from "lucide-react";
import { useCallback, useEffect, useState } from "react";
import { toast } from "sonner";
import { useOptionalAppPrefs } from "@/components/layout/app-prefs";
import { PREVIEW_NOT_SAVED } from "@/components/shared/use-server-action";
import { Button } from "@/components/ui/button";
import { removePushSubscriptionAction, savePushSubscriptionAction, sendTestPushAction } from "@/actions/push";

type State = "checking" | "unsupported" | "no-worker" | "blocked" | "off" | "on";

const PUBLIC_KEY = process.env.NEXT_PUBLIC_VAPID_PUBLIC_KEY ?? "";

/** The VAPID public key as the bytes PushManager.subscribe wants. */
function keyBytes(base64url: string): Uint8Array<ArrayBuffer> {
  const padded = (base64url + "=".repeat((4 - (base64url.length % 4)) % 4)).replace(/-/g, "+").replace(/_/g, "/");
  const raw = atob(padded);
  const bytes = new Uint8Array(new ArrayBuffer(raw.length));
  for (let i = 0; i < raw.length; i += 1) bytes[i] = raw.charCodeAt(i);
  return bytes;
}

async function currentRegistration(): Promise<ServiceWorkerRegistration | null> {
  if (!("serviceWorker" in navigator)) return null;
  return (await navigator.serviceWorker.getRegistration()) ?? null;
}

/**
 * "Notify me on this phone": push notifications that arrive while FinSight is
 * closed (bill reminders, budget alerts, late pay, goals). Sent twice a day by
 * the scheduled notifier. Per device: each phone or browser turns it on itself.
 */
export function PushSettings() {
  const preview = useOptionalAppPrefs()?.preview ?? false;
  const [state, setState] = useState<State>("checking");
  const [busy, setBusy] = useState<"on" | "off" | "test" | null>(null);

  const refresh = useCallback(async () => {
    if (!("Notification" in window) || !("PushManager" in window) || !("serviceWorker" in navigator) || !PUBLIC_KEY) {
      setState("unsupported");
      return;
    }
    if (Notification.permission === "denied") {
      setState("blocked");
      return;
    }
    const registration = await currentRegistration();
    if (!registration) {
      setState("no-worker");
      return;
    }
    const subscription = await registration.pushManager.getSubscription();
    setState(subscription && Notification.permission === "granted" ? "on" : "off");
  }, []);

  useEffect(() => {
    // Browser capabilities are only known on the client.
    // eslint-disable-next-line react-hooks/set-state-in-effect
    void refresh();
  }, [refresh]);

  const turnOn = async () => {
    if (preview) return void toast.info(PREVIEW_NOT_SAVED);
    setBusy("on");
    try {
      const permission = await Notification.requestPermission();
      if (permission !== "granted") {
        toast.error(
          permission === "denied" ? "Notifications are blocked for FinSight in this browser's settings." : "Notifications weren't allowed.",
        );
        return;
      }
      const registration = await navigator.serviceWorker.ready;
      const existing = await registration.pushManager.getSubscription();
      const subscription =
        existing ?? (await registration.pushManager.subscribe({ userVisibleOnly: true, applicationServerKey: keyBytes(PUBLIC_KEY) }));
      const result = await savePushSubscriptionAction(subscription.toJSON(), navigator.userAgent);
      if (result.ok) toast.success(result.message ?? "Notifications are on");
      else toast.error(result.error);
    } catch {
      toast.error("This browser couldn't turn on notifications. Try again in the installed app.");
    } finally {
      setBusy(null);
      void refresh();
    }
  };

  const turnOff = async () => {
    if (preview) return void toast.info(PREVIEW_NOT_SAVED);
    setBusy("off");
    try {
      const subscription = await (await currentRegistration())?.pushManager.getSubscription();
      if (subscription) {
        await removePushSubscriptionAction(subscription.endpoint);
        await subscription.unsubscribe();
      }
      toast.success("Notifications are off for this device");
    } finally {
      setBusy(null);
      void refresh();
    }
  };

  const sendTest = async () => {
    if (preview) return void toast.info(PREVIEW_NOT_SAVED);
    setBusy("test");
    const result = await sendTestPushAction();
    setBusy(null);
    if (result.ok) toast.success(`${result.message}. It should appear in a few seconds.`);
    else toast.error(result.error);
  };

  return (
    <div className="border-t pt-5">
      <p className="mb-1 text-sm font-medium">Notify me on this device</p>
      <p className="mb-3 text-[13px] text-muted-foreground">
        Bill reminders and budget alerts arrive even when FinSight is closed. Checked twice a day, around 9 AM and 7 PM.
      </p>
      {state === "checking" && <p className="text-sm text-muted-foreground">Checking this browser…</p>}
      {state === "unsupported" && (
        <p className="text-sm text-muted-foreground">
          This browser can&apos;t receive notifications. On iPhone, add FinSight to your home screen first and open it from there.
        </p>
      )}
      {state === "no-worker" && (
        <p className="text-sm text-muted-foreground">
          Notifications work in the installed app and on the live site. Open FinSight there to turn them on.
        </p>
      )}
      {state === "blocked" && (
        <p className="text-sm text-muted-foreground">
          Notifications are blocked for FinSight. Allow them in your phone&apos;s settings (Apps → FinSight → Notifications), then come
          back.
        </p>
      )}
      {state === "off" && (
        <Button type="button" variant="outline" className="gap-2" onClick={turnOn} disabled={busy !== null}>
          {busy === "on" ? <Loader2 className="size-4 animate-spin" aria-hidden /> : <BellRing className="size-4" aria-hidden />}
          Turn on notifications
        </Button>
      )}
      {state === "on" && (
        <div className="flex flex-wrap items-center gap-2">
          <p className="mr-2 flex items-center gap-1.5 text-sm text-income">
            <BellRing className="size-4" aria-hidden /> On for this device
          </p>
          <Button type="button" variant="outline" size="sm" className="gap-2" onClick={sendTest} disabled={busy !== null}>
            {busy === "test" ? <Loader2 className="size-4 animate-spin" aria-hidden /> : <Send className="size-4" aria-hidden />}
            Send a test
          </Button>
          <Button type="button" variant="ghost" size="sm" className="gap-2" onClick={turnOff} disabled={busy !== null}>
            {busy === "off" ? <Loader2 className="size-4 animate-spin" aria-hidden /> : <BellOff className="size-4" aria-hidden />}
            Turn off
          </Button>
        </div>
      )}
    </div>
  );
}
