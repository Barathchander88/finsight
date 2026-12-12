/**
 * App lock: the signed unlock cookie, its 10-minute idle window, the signing
 * key, the proxy's lock decision, and the PIN rules.
 */
import { createHmac } from "node:crypto";
import { describe, expect, it } from "vitest";
import {
  cookieOptions,
  hashDevice,
  isUnlocked,
  lockDecision,
  newDeviceId,
  readUnlock,
  renewUnlock,
  signUnlock,
  UNLOCK_IDLE_MS,
  unlockSecret,
} from "@/lib/pin/lock";
import { isTrivialPin, pinSetupSchema, unlockRequestSchema } from "@/lib/validation/pin";

const secret = Buffer.alloc(32, 7);
const otherSecret = Buffer.alloc(32, 8);
const device = hashDevice("device-cookie");
const now = Date.UTC(2026, 11, 11, 10, 0, 0);

describe("device id", () => {
  it("is random and only its sha256 hex is stored", () => {
    const a = newDeviceId();
    expect(a).toMatch(/^[A-Za-z0-9_-]{43}$/);
    expect(newDeviceId()).not.toBe(a);
    expect(hashDevice(a)).toMatch(/^[0-9a-f]{64}$/);
    expect(hashDevice(a)).toBe(hashDevice(a));
  });
});

describe("unlock token", () => {
  it("round-trips signed claims", () => {
    const token = signUnlock({ u: "user-1", d: device, exp: now + 1000 }, secret);
    expect(readUnlock(token, secret)).toEqual({ u: "user-1", d: device, exp: now + 1000 });
  });

  it("rejects a wrong key, a changed body, or a malformed token", () => {
    const token = signUnlock({ u: "user-1", d: device, exp: now + 1000 }, secret);
    const [body, sig] = token.split(".");
    const forged = Buffer.from(JSON.stringify({ u: "user-2", d: device, exp: now + 1000 })).toString("base64url");
    expect(readUnlock(token, otherSecret)).toBeNull();
    expect(readUnlock(`${forged}.${sig}`, secret)).toBeNull();
    expect(readUnlock(`${body}.${sig}.x`, secret)).toBeNull();
    expect(readUnlock(body, secret)).toBeNull();
    expect(readUnlock(`${body}.AAAA`, secret)).toBeNull();
    expect(readUnlock(undefined, secret)).toBeNull();
    expect(readUnlock("", secret)).toBeNull();
  });

  it("rejects correctly signed bodies that are not valid claims", () => {
    const token = (raw: string) => {
      const body = Buffer.from(raw).toString("base64url");
      return `${body}.${createHmac("sha256", secret).update(body).digest("base64url")}`;
    };
    expect(readUnlock(token(JSON.stringify({ u: "a", d: "b", exp: 5 })), secret)).toEqual({ u: "a", d: "b", exp: 5 });
    expect(readUnlock(token("not json"), secret)).toBeNull();
    expect(readUnlock(token(JSON.stringify({ u: "a", d: "b", exp: "soon" })), secret)).toBeNull();
    expect(readUnlock(token(JSON.stringify({ u: 1, d: "b", exp: 5 })), secret)).toBeNull();
  });

  it("unlocks only this user, this device, before expiry", () => {
    const token = renewUnlock("user-1", device, now, secret);
    const ok = { userId: "user-1", deviceHash: device, now, secret };
    expect(isUnlocked(token, ok)).toBe(true);
    expect(isUnlocked(token, { ...ok, now: now + UNLOCK_IDLE_MS - 1 })).toBe(true);
    expect(isUnlocked(token, { ...ok, now: now + UNLOCK_IDLE_MS })).toBe(false);
    expect(isUnlocked(token, { ...ok, userId: "user-2" })).toBe(false);
    expect(isUnlocked(token, { ...ok, deviceHash: hashDevice("other phone") })).toBe(false);
    expect(isUnlocked(token, { ...ok, deviceHash: null })).toBe(false);
    expect(isUnlocked(token, { ...ok, secret: null })).toBe(false);
    expect(isUnlocked(token, { ...ok, secret: otherSecret })).toBe(false);
    expect(isUnlocked(undefined, ok)).toBe(false);
  });

  it("renewing moves the idle window forward", () => {
    const later = now + 9 * 60 * 1000;
    const renewed = renewUnlock("user-1", device, later, secret);
    expect(readUnlock(renewed, secret)!.exp).toBe(later + UNLOCK_IDLE_MS);
  });
});

describe("unlockSecret", () => {
  it("uses FINSIGHT_UNLOCK_SECRET when it is long enough", () => {
    const own = "x".repeat(40);
    expect(unlockSecret({ FINSIGHT_UNLOCK_SECRET: own, SUPABASE_SECRET_KEY: "sb" })!.toString("utf8")).toBe(own);
  });

  it("otherwise derives a 32-byte key from the Supabase secret key", () => {
    const a = unlockSecret({ FINSIGHT_UNLOCK_SECRET: "short", SUPABASE_SECRET_KEY: "sb_secret_abc" });
    expect(a).toHaveLength(32);
    expect(a!.equals(unlockSecret({ SUPABASE_SECRET_KEY: "sb_secret_abc" })!)).toBe(true);
    expect(a!.equals(unlockSecret({ SUPABASE_SECRET_KEY: "sb_secret_xyz" })!)).toBe(false);
    expect(a!.toString("utf8")).not.toContain("sb_secret_abc");
  });

  it("is null with no key at all", () => {
    expect(unlockSecret({})).toBeNull();
    expect(unlockSecret({ SUPABASE_SECRET_KEY: "  " })).toBeNull();
  });
});

describe("cookieOptions", () => {
  it("is httpOnly, lax, site-wide", () => {
    expect(cookieOptions(600)).toMatchObject({ httpOnly: true, sameSite: "lax", path: "/", maxAge: 600 });
  });
});

describe("lockDecision", () => {
  const locked = { userId: "user-1", pinHint: true, unlocked: false, method: "GET" };

  it("allows everyone without a PIN, signed out, or already unlocked", () => {
    expect(lockDecision({ ...locked, pathname: "/dashboard", userId: null })).toBe("allow");
    expect(lockDecision({ ...locked, pathname: "/dashboard", pinHint: false })).toBe("allow");
    expect(lockDecision({ ...locked, pathname: "/dashboard", unlocked: true })).toBe("allow");
  });

  it("sends locked page loads to the PIN screen", () => {
    expect(lockDecision({ ...locked, pathname: "/dashboard" })).toBe("unlock");
    expect(lockDecision({ ...locked, pathname: "/spend", method: "HEAD" })).toBe("unlock");
    expect(lockDecision({ ...locked, pathname: "/" })).toBe("unlock");
  });

  it("keeps the unlock, auth, preview and app-shell paths open", () => {
    for (const pathname of [
      "/unlock",
      "/sign-in",
      "/auth/callback",
      "/offline",
      "/preview/spend",
      "/icons/icon-192.png",
      "/sw.js",
      "/manifest.webmanifest",
      "/apple-icon.png",
    ]) {
      expect(lockDecision({ ...locked, pathname }), pathname).toBe("allow");
    }
  });

  it("does not open look-alike paths", () => {
    expect(lockDecision({ ...locked, pathname: "/unlocked-secrets" })).toBe("unlock");
    expect(lockDecision({ ...locked, pathname: "/previews" })).toBe("unlock");
    expect(lockDecision({ ...locked, pathname: "/sw.js.map" })).toBe("unlock");
  });

  it("answers the private API with 423 and lets actions reach withUser", () => {
    expect(lockDecision({ ...locked, pathname: "/api/export" })).toBe("locked-api");
    expect(lockDecision({ ...locked, pathname: "/api/export", method: "POST" })).toBe("locked-api");
    expect(lockDecision({ ...locked, pathname: "/transactions", method: "POST" })).toBe("allow");
  });
});

describe("PIN rules", () => {
  it("flags repeated digits and straight runs", () => {
    for (const pin of ["0000", "1111", "1234", "6789", "4321", "9876", "0123", "3210"]) expect(isTrivialPin(pin), pin).toBe(true);
    for (const pin of ["2580", "1357", "1122", "9012", "0987"]) expect(isTrivialPin(pin), pin).toBe(false);
  });

  it("accepts a good, matching PIN", () => {
    expect(pinSetupSchema.safeParse({ pin: " 2580", confirm: "2580 " }).success).toBe(true);
  });

  it("explains every problem", () => {
    const issues = (v: { pin: string; confirm: string }) => {
      const r = pinSetupSchema.safeParse(v);
      return r.success ? [] : r.error.issues.map((i) => `${i.path.join(".")}: ${i.message}`);
    };
    expect(issues({ pin: "12a4", confirm: "12a4" })).toEqual(["pin: Use exactly 4 digits"]);
    expect(issues({ pin: "25801", confirm: "25801" })).toEqual(["pin: Use exactly 4 digits"]);
    expect(issues({ pin: "1111", confirm: "1111" })).toEqual(["pin: That PIN is too easy to guess. Choose another"]);
    expect(issues({ pin: "2580", confirm: "2581" })).toEqual(["confirm: The two PINs don't match"]);
  });

  it("validates an unlock request", () => {
    expect(unlockRequestSchema.safeParse({ pin: "2580", next: "/spend" }).success).toBe(true);
    expect(unlockRequestSchema.safeParse({ pin: "2580" }).success).toBe(true);
    expect(unlockRequestSchema.safeParse({ pin: "258" }).success).toBe(false);
    expect(unlockRequestSchema.safeParse({ pin: "2580", next: "/x".repeat(300) }).success).toBe(false);
  });
});
