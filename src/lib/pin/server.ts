import "server-only";

/**
 * Server-side app-lock checks. The database row (device_pins) is the truth;
 * the fs_pin cookie is only a hint for the proxy.
 */
import { cookies } from "next/headers";
import type { createClient } from "@/lib/supabase/server";
import { DEVICE_COOKIE, hashDevice, isUnlocked, UNLOCK_COOKIE, unlockSecret } from "./lock";

type Supabase = Awaited<ReturnType<typeof createClient>>;

/** PostgREST / Postgres codes for "the table doesn't exist" (migration 6 not applied yet). */
const MISSING_TABLE = new Set(["PGRST205", "42P01"]);

export interface DevicePinState {
  /** The app lock can be used here (signing key + migration present). */
  supported: boolean;
  /** This device has an active (not locked) PIN. */
  enabled: boolean;
  /** The PIN was locked after 5 wrong tries; a new one must be set. */
  locked: boolean;
  lastUsedAt: string | null;
  deviceHash: string | null;
}

export async function deviceHashFromCookies(): Promise<string | null> {
  const store = await cookies();
  const id = store.get(DEVICE_COOKIE)?.value;
  return id ? hashDevice(id) : null;
}

export async function devicePinState(supabase: Supabase): Promise<DevicePinState> {
  const deviceHash = await deviceHashFromCookies();
  const secret = unlockSecret();
  const base = { supported: secret !== null, enabled: false, locked: false, lastUsedAt: null, deviceHash };
  if (!deviceHash) return base;
  const { data, error } = await supabase
    .from("device_pins")
    .select("locked_at, last_used_at")
    .eq("device_id_hash", deviceHash)
    .maybeSingle();
  if (error) {
    if (MISSING_TABLE.has(error.code ?? "")) return { ...base, supported: false };
    throw new Error("device_pins read failed");
  }
  if (!data) return base;
  return {
    ...base,
    enabled: data.locked_at === null,
    locked: data.locked_at !== null,
    lastUsedAt: (data.last_used_at as string | null) ?? null,
  };
}

/**
 * True when this request may change data: no active PIN on this device, or a
 * valid unlock cookie. A locked PIN counts as no PIN: reaching it took 5 wrong
 * tries, which signed the session out, so any session now is a fresh sign-in.
 */
export async function appUnlocked(userId: string, supabase: Supabase): Promise<boolean> {
  let state: DevicePinState;
  try {
    state = await devicePinState(supabase);
  } catch {
    return false;
  }
  if (!state.enabled) return true;
  const store = await cookies();
  return isUnlocked(store.get(UNLOCK_COOKIE)?.value, {
    userId,
    deviceHash: state.deviceHash,
    now: Date.now(),
    secret: unlockSecret(),
  });
}
