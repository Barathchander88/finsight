"use server";

/**
 * App lock: set, check and remove this device's 4-digit PIN. The PIN itself is
 * hashed and counted in the database (migration 6); these actions only manage
 * the httpOnly cookies around it. See src/lib/pin/lock.ts for the cookie model.
 */
import { cookies } from "next/headers";
import { redirect } from "next/navigation";
import { HOME_ROUTE, SIGN_IN_ROUTE, safeNextPath } from "@/constants/routes";
import {
  cookieOptions,
  DEVICE_COOKIE,
  DEVICE_MAX_AGE_S,
  hashDevice,
  newDeviceId,
  PIN_HINT_COOKIE,
  renewUnlock,
  UNLOCK_COOKIE,
  UNLOCK_IDLE_MS,
  unlockSecret,
} from "@/lib/pin/lock";
import { devicePinState, type DevicePinState } from "@/lib/pin/server";
import { isSupabaseConfigured } from "@/lib/supabase/env";
import { createClient } from "@/lib/supabase/server";
import { type ActionResult, fieldErrors } from "@/lib/validation/common";
import { pinSetupSchema, unlockRequestSchema } from "@/lib/validation/pin";
import { dbMessage, ok, withUser } from "./_shared";

const UNAVAILABLE = "The app lock isn't available on this server yet.";

async function clearLockCookies() {
  const store = await cookies();
  store.delete(PIN_HINT_COOKIE);
  store.delete(UNLOCK_COOKIE);
}

async function setUnlocked(userId: string, deviceHash: string) {
  const secret = unlockSecret();
  if (!secret) return;
  const store = await cookies();
  store.set(UNLOCK_COOKIE, renewUnlock(userId, deviceHash, Date.now(), secret), cookieOptions(UNLOCK_IDLE_MS / 1000));
}

export type PinStatus = Omit<DevicePinState, "deviceHash">;

/** Whether this device has a PIN (for Settings). Works while locked. */
export async function pinStatusAction(): Promise<ActionResult<PinStatus>> {
  return withUser(
    async ({ supabase }) => {
      try {
        const state = await devicePinState(supabase);
        // The device hash stays on the server.
        return {
          ok: true,
          data: { supported: state.supported, enabled: state.enabled, locked: state.locked, lastUsedAt: state.lastUsedAt },
        };
      } catch {
        return { ok: false, error: "The app lock status couldn't be read. Try again." };
      }
    },
    { allowLocked: true },
  );
}

/** Set or change this device's PIN. Changing an active PIN needs the app unlocked (withUser). */
export async function setPinAction(input: unknown): Promise<ActionResult> {
  return withUser(async ({ user, supabase }) => {
    const parsed = pinSetupSchema.safeParse(input);
    if (!parsed.success) return { ok: false, error: "Check the PIN", fieldErrors: fieldErrors(parsed.error) };
    if (!unlockSecret()) return { ok: false, error: UNAVAILABLE };

    const store = await cookies();
    let deviceId = store.get(DEVICE_COOKIE)?.value;
    if (!deviceId) {
      deviceId = newDeviceId();
      store.set(DEVICE_COOKIE, deviceId, cookieOptions(DEVICE_MAX_AGE_S));
    }
    const deviceHash = hashDevice(deviceId);

    const { error } = await supabase.rpc("set_device_pin", { p_device: deviceHash, p_pin: parsed.data.pin });
    if (error) {
      if (error.code === "PGRST202" || error.code === "42883") return { ok: false, error: UNAVAILABLE };
      return { ok: false, error: dbMessage(error, "The PIN couldn't be saved. Try again."), fieldErrors: { pin: "Choose another PIN" } };
    }
    store.set(PIN_HINT_COOKIE, "1", cookieOptions(DEVICE_MAX_AGE_S));
    await setUnlocked(user.id, deviceHash);
    return ok("PIN set. FinSight will ask for it on this phone.");
  });
}

/** Turn the app lock off on this device. Needs the app unlocked. */
export async function removePinAction(): Promise<ActionResult> {
  return withUser(async ({ supabase }) => {
    const store = await cookies();
    const deviceId = store.get(DEVICE_COOKIE)?.value;
    if (deviceId) {
      const { error } = await supabase.rpc("remove_device_pin", { p_device: hashDevice(deviceId) });
      if (error) return { ok: false, error: "The PIN couldn't be removed. Try again." };
    }
    await clearLockCookies();
    return ok("App lock turned off on this phone");
  });
}

export type UnlockResult =
  { status: "ok"; next: string } | { status: "wrong"; remaining: number; error: string } | { status: "error"; error: string };

/**
 * Check the PIN. Right → the unlock cookie and the page the user wanted.
 * Fifth wrong PIN → the device's PIN is locked, the session is signed out and
 * the user goes to sign-in (a redirect, so this never returns then).
 */
export async function unlockAction(input: unknown): Promise<UnlockResult> {
  if (!isSupabaseConfigured()) return { status: "error", error: "Sign-in isn't available in the preview." };
  const parsed = unlockRequestSchema.safeParse(input);
  if (!parsed.success) return { status: "error", error: "Enter your 4-digit PIN" };
  const next = safeNextPath(parsed.data.next, HOME_ROUTE);

  const result = await withUser<{ verdict: string; deviceHash: string; userId: string }>(
    async ({ user, supabase }) => {
      const deviceId = (await cookies()).get(DEVICE_COOKIE)?.value;
      if (!deviceId) return { ok: true, data: { verdict: "none", deviceHash: "", userId: user.id } };
      const deviceHash = hashDevice(deviceId);
      const { data, error } = await supabase.rpc("verify_device_pin", { p_device: deviceHash, p_pin: parsed.data.pin });
      if (error) return { ok: false, error: "The PIN couldn't be checked. Try again." };
      return { ok: true, data: { verdict: String(data), deviceHash, userId: user.id } };
    },
    { allowLocked: true },
  );
  if (!result.ok) return { status: "error", error: result.error };
  const { verdict, deviceHash, userId } = result.data!;

  if (verdict === "ok") {
    await setUnlocked(userId, deviceHash);
    return { status: "ok", next };
  }
  if (verdict === "none") {
    // No PIN on this device (removed elsewhere): drop the stale hint.
    await clearLockCookies();
    return { status: "ok", next };
  }
  if (verdict.startsWith("wrong:")) {
    const remaining = Number(verdict.slice(6)) || 0;
    return {
      status: "wrong",
      remaining,
      error: remaining === 1 ? "Wrong PIN. 1 try left before you're signed out." : `Wrong PIN. ${remaining} tries left.`,
    };
  }
  // "locked": sign out on this device; a full sign-in is needed, then a new PIN.
  await signOutHere();
  redirect(`${SIGN_IN_ROUTE}?error=pin-locked`);
}

/** Drops a stale fs_pin hint when this device no longer has an active PIN. */
export async function clearStaleLockAction(): Promise<void> {
  if (!isSupabaseConfigured()) return;
  await withUser(
    async ({ supabase }) => {
      const state = await devicePinState(supabase).catch(() => null);
      if (state && !state.enabled) await clearLockCookies();
      return { ok: true };
    },
    { allowLocked: true },
  );
}

/** "Forgot PIN": remove this device's PIN, sign out, and sign in again with the password. */
export async function forgotPinAction(): Promise<void> {
  if (isSupabaseConfigured()) {
    await withUser(
      async ({ supabase }) => {
        const deviceId = (await cookies()).get(DEVICE_COOKIE)?.value;
        if (deviceId) await supabase.rpc("remove_device_pin", { p_device: hashDevice(deviceId) });
        return { ok: true };
      },
      { allowLocked: true },
    );
    await signOutHere();
  }
  redirect(`${SIGN_IN_ROUTE}?error=pin-reset`);
}

async function signOutHere() {
  const supabase = await createClient();
  await supabase.auth.signOut({ scope: "local" });
  await clearLockCookies();
}

/**
 * "Reset this phone": forget everything FinSight keeps on this device, but
 * nothing in the account. Removes this device's PIN and push subscription,
 * clears the device and lock cookies and signs out here. The browser side
 * (saved settings, cached files, the push registration) is cleared by the
 * Settings button before it calls this.
 */
export async function resetThisDeviceAction(pushEndpoint: unknown): Promise<void> {
  if (isSupabaseConfigured()) {
    await withUser(async ({ user, supabase }) => {
      const store = await cookies();
      const deviceId = store.get(DEVICE_COOKIE)?.value;
      if (deviceId) await supabase.rpc("remove_device_pin", { p_device: hashDevice(deviceId) });
      if (typeof pushEndpoint === "string" && pushEndpoint.startsWith("https://")) {
        await supabase.from("push_subscriptions").delete().eq("endpoint", pushEndpoint).eq("user_id", user.id);
      }
      return { ok: true };
    });
    await signOutHere();
    (await cookies()).delete(DEVICE_COOKIE);
  }
  redirect(`${SIGN_IN_ROUTE}?error=device-reset`);
}
