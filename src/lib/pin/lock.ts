/**
 * App lock ("sign in once per phone, then a 4-digit PIN opens the app").
 *
 * Three httpOnly cookies, none readable by page scripts:
 *  - fs_device   random 32-byte id for this browser/phone (1 year). Only its
 *                sha256 is stored in the database (device_pins.device_id_hash).
 *  - fs_pin      "1" when this device has a PIN. A hint so the proxy needn't
 *                query the database on every request; server actions check the
 *                database row itself (src/lib/pin/server.ts).
 *  - fs_unlocked HMAC-signed {user, device, expiry}. Valid for 10 minutes and
 *                renewed on every request, so the PIN is asked again after 10
 *                idle minutes or when the app is reopened later.
 *
 * Pure functions (Node crypto only) so the proxy, actions and tests share them.
 */
import { createHash, createHmac, hkdfSync, randomBytes, timingSafeEqual } from "node:crypto";

export const DEVICE_COOKIE = "fs_device";
export const PIN_HINT_COOKIE = "fs_pin";
export const UNLOCK_COOKIE = "fs_unlocked";

/** Idle time before the PIN is asked again. */
export const UNLOCK_IDLE_MS = 10 * 60 * 1000;
export const DEVICE_MAX_AGE_S = 365 * 24 * 60 * 60;

export const UNLOCK_PATH = "/unlock";

export function cookieOptions(maxAgeSeconds: number) {
  return {
    httpOnly: true,
    secure: process.env.NODE_ENV === "production",
    sameSite: "lax" as const,
    path: "/",
    maxAge: maxAgeSeconds,
  };
}

/**
 * The signing key: FINSIGHT_UNLOCK_SECRET (at least 32 characters) or, failing
 * that, a key derived from SUPABASE_SECRET_KEY with HKDF. Null when neither is
 * set: the app lock is then unavailable.
 */
export function unlockSecret(env: Record<string, string | undefined> = process.env): Buffer | null {
  const own = env.FINSIGHT_UNLOCK_SECRET?.trim();
  if (own && own.length >= 32) return Buffer.from(own, "utf8");
  const base = env.SUPABASE_SECRET_KEY?.trim();
  if (!base) return null;
  return Buffer.from(hkdfSync("sha256", base, "finsight", "app-lock v1", 32));
}

export function newDeviceId(): string {
  return randomBytes(32).toString("base64url");
}

/** sha256 hex of the device cookie: the only form the database ever sees. */
export function hashDevice(deviceId: string): string {
  return createHash("sha256").update(deviceId, "utf8").digest("hex");
}

export interface UnlockClaims {
  /** user id */
  u: string;
  /** device hash */
  d: string;
  /** expiry, ms since epoch */
  exp: number;
}

function mac(body: string, secret: Buffer): Buffer {
  return createHmac("sha256", secret).update(body, "utf8").digest();
}

export function signUnlock(claims: UnlockClaims, secret: Buffer): string {
  const body = Buffer.from(JSON.stringify(claims), "utf8").toString("base64url");
  return `${body}.${mac(body, secret).toString("base64url")}`;
}

/** The claims of a correctly signed token, or null. Expiry is not checked here. */
export function readUnlock(token: string | undefined, secret: Buffer): UnlockClaims | null {
  if (!token) return null;
  const [body, sig, extra] = token.split(".");
  if (!body || !sig || extra !== undefined) return null;
  const given = Buffer.from(sig, "base64url");
  const expected = mac(body, secret);
  if (given.length !== expected.length || !timingSafeEqual(given, expected)) return null;
  try {
    const claims = JSON.parse(Buffer.from(body, "base64url").toString("utf8")) as Partial<UnlockClaims>;
    if (typeof claims.u !== "string" || typeof claims.d !== "string" || typeof claims.exp !== "number") return null;
    return { u: claims.u, d: claims.d, exp: claims.exp };
  } catch {
    return null;
  }
}

/** True when the token unlocks this user on this device right now. */
export function isUnlocked(
  token: string | undefined,
  o: { userId: string; deviceHash: string | null; now: number; secret: Buffer | null },
): boolean {
  if (!o.secret || !o.deviceHash) return false;
  const claims = readUnlock(token, o.secret);
  return claims !== null && claims.u === o.userId && claims.d === o.deviceHash && claims.exp > o.now;
}

/** A fresh token for the next idle window. */
export function renewUnlock(userId: string, deviceHash: string, now: number, secret: Buffer): string {
  return signUnlock({ u: userId, d: deviceHash, exp: now + UNLOCK_IDLE_MS }, secret);
}

/** Paths that must work while the app is locked. */
const OPEN_PREFIXES = [
  UNLOCK_PATH,
  "/sign-in",
  "/sign-up",
  "/forgot-password",
  "/check-email",
  "/auth/",
  "/offline",
  "/preview",
  "/setup",
  "/icons/",
];
const OPEN_EXACT = ["/sw.js", "/manifest.webmanifest", "/icon.svg", "/apple-icon.png", "/favicon.ico", "/robots.txt"];

export type LockDecision = "allow" | "unlock" | "locked-api";

/**
 * What the proxy does with a request. Only page loads are redirected; server
 * actions (POST) go through and are refused by withUser if still locked, and
 * the private API answers 423.
 */
export function lockDecision(o: {
  pathname: string;
  method: string;
  userId: string | null;
  pinHint: boolean;
  unlocked: boolean;
}): LockDecision {
  if (!o.userId || !o.pinHint || o.unlocked) return "allow";
  if (OPEN_EXACT.includes(o.pathname)) return "allow";
  const open = OPEN_PREFIXES.some((p) => (p.endsWith("/") ? o.pathname.startsWith(p) : o.pathname === p || o.pathname.startsWith(`${p}/`)));
  if (open) return "allow";
  if (o.pathname.startsWith("/api/")) return "locked-api";
  if (o.method !== "GET" && o.method !== "HEAD") return "allow";
  return "unlock";
}
