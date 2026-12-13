"use client";

/**
 * Browser side of push notifications, shared by Settings → Notifications and
 * the one-time "Turn on notifications" pop-up.
 */
import { savePushSubscriptionAction } from "@/actions/push";

export type PushState = "unsupported" | "no-worker" | "blocked" | "off" | "on";

const PUBLIC_KEY = process.env.NEXT_PUBLIC_VAPID_PUBLIC_KEY ?? "";

/** The VAPID public key as the bytes PushManager.subscribe wants. */
export function keyBytes(base64url: string): Uint8Array<ArrayBuffer> {
  const padded = (base64url + "=".repeat((4 - (base64url.length % 4)) % 4)).replace(/-/g, "+").replace(/_/g, "/");
  const raw = atob(padded);
  const bytes = new Uint8Array(new ArrayBuffer(raw.length));
  for (let i = 0; i < raw.length; i += 1) bytes[i] = raw.charCodeAt(i);
  return bytes;
}

export async function currentRegistration(): Promise<ServiceWorkerRegistration | null> {
  if (!("serviceWorker" in navigator)) return null;
  return (await navigator.serviceWorker.getRegistration()) ?? null;
}

/** Whether this device can get, has blocked, or already gets FinSight notifications. */
export async function pushState(): Promise<PushState> {
  if (!("Notification" in window) || !("PushManager" in window) || !("serviceWorker" in navigator) || !PUBLIC_KEY) {
    return "unsupported";
  }
  if (Notification.permission === "denied") return "blocked";
  const registration = await currentRegistration();
  if (!registration) return "no-worker";
  const subscription = await registration.pushManager.getSubscription();
  return subscription && Notification.permission === "granted" ? "on" : "off";
}

export type EnableResult = { ok: true; message: string } | { ok: false; error: string; denied?: boolean };

/** Asks the phone for permission, subscribes and saves the device. Must run from a tap. */
export async function enablePush(): Promise<EnableResult> {
  try {
    const permission = await Notification.requestPermission();
    if (permission !== "granted") {
      return permission === "denied"
        ? { ok: false, denied: true, error: "Notifications are blocked for FinSight in this phone's settings." }
        : { ok: false, error: "Notifications weren't allowed." };
    }
    const registration = await navigator.serviceWorker.ready;
    const existing = await registration.pushManager.getSubscription();
    const subscription =
      existing ?? (await registration.pushManager.subscribe({ userVisibleOnly: true, applicationServerKey: keyBytes(PUBLIC_KEY) }));
    const result = await savePushSubscriptionAction(subscription.toJSON(), navigator.userAgent);
    return result.ok ? { ok: true, message: result.message ?? "Notifications are on" } : { ok: false, error: result.error };
  } catch {
    return { ok: false, error: "This browser couldn't turn on notifications. Try again in the installed app." };
  }
}
