/**
 * Migration 6: the app-lock PIN, against real Postgres (PGlite + pgcrypto).
 * The hash is never readable, writes only go through the functions, guesses are
 * counted and the fifth wrong PIN locks the device until a new PIN is set.
 */
import type { PGlite } from "@electric-sql/pglite";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { asAnon, asUser, createDatabase, createUser } from "../support/pg";

const A = "aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa";
const B = "bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb";
const PHONE = "a".repeat(64);
const LAPTOP = "b".repeat(64);

let db: PGlite;

async function verify(user: string, device: string, pin: string): Promise<string> {
  return asUser(db, user, async () => {
    const r = await db.query<{ result: string }>(`select public.verify_device_pin($1, $2) as result`, [device, pin]);
    return r.rows[0]!.result;
  });
}

async function setPin(user: string, device: string, pin: string): Promise<void> {
  await asUser(db, user, () => db.query(`select public.set_device_pin($1, $2)`, [device, pin]));
}

beforeAll(async () => {
  db = await createDatabase();
  await createUser(db, A, "asha@example.com", "Asha Rao");
  await createUser(db, B, "bala@example.com");
});

afterAll(async () => {
  await db.close();
});

describe("device PINs", () => {
  it("sets a PIN and verifies it", async () => {
    await setPin(A, PHONE, "4826");
    expect(await verify(A, PHONE, "4826")).toBe("ok");
    expect(await verify(A, LAPTOP, "4826")).toBe("none");
  });

  it("stores only a bcrypt hash, and the hash column can't be read", async () => {
    const raw = await db.query<{ pin_hash: string }>(`select pin_hash from public.device_pins where user_id = $1`, [A]);
    expect(raw.rows[0]!.pin_hash).toMatch(/^\$2a\$08\$/);
    expect(raw.rows[0]!.pin_hash).not.toContain("4826");
    await expect(asUser(db, A, () => db.query(`select pin_hash from public.device_pins`))).rejects.toThrow(/permission denied/);
    const visible = await asUser(db, A, () => db.query<{ failed_attempts: number }>(`select failed_attempts from public.device_pins`));
    expect(visible.rows).toHaveLength(1);
  });

  it("refuses direct inserts and updates", async () => {
    await expect(
      asUser(db, A, () => db.query(`insert into public.device_pins (device_id_hash, pin_hash) values ($1, 'x')`, [LAPTOP])),
    ).rejects.toThrow(/permission denied/);
    await expect(asUser(db, A, () => db.query(`update public.device_pins set failed_attempts = 0`))).rejects.toThrow(/permission denied/);
  });

  it("rejects malformed and easy PINs", async () => {
    for (const pin of ["123", "12345", "abcd", "0000", "7777", "1234", "9876", "4321"]) {
      await expect(setPin(A, PHONE, pin)).rejects.toThrow(/4 digits|too easy/);
    }
    await expect(setPin(A, "not-a-hash", "4826")).rejects.toThrow(/device/);
  });

  it("counts wrong guesses and locks on the fifth", async () => {
    await setPin(A, PHONE, "4826");
    expect(await verify(A, PHONE, "1111")).toBe("wrong:4");
    expect(await verify(A, PHONE, "2222")).toBe("wrong:3");
    // A correct PIN resets the count.
    expect(await verify(A, PHONE, "4826")).toBe("ok");
    for (const left of [4, 3, 2, 1]) expect(await verify(A, PHONE, "1111")).toBe(`wrong:${left}`);
    expect(await verify(A, PHONE, "1111")).toBe("locked");
    // Even the right PIN can't open a locked device.
    expect(await verify(A, PHONE, "4826")).toBe("locked");
  });

  it("setting a new PIN after a full sign-in clears the lock", async () => {
    await setPin(A, PHONE, "5937");
    expect(await verify(A, PHONE, "5937")).toBe("ok");
    expect(await verify(A, PHONE, "4826")).toBe("wrong:4");
  });

  it("keeps users apart", async () => {
    expect(await verify(B, PHONE, "5937")).toBe("none");
    const seen = await asUser(db, B, () => db.query(`select id from public.device_pins`));
    expect(seen.rows).toHaveLength(0);
    await asUser(db, B, () => db.query(`select public.remove_device_pin($1)`, [PHONE]));
    expect(await verify(A, PHONE, "5937")).toBe("ok");
  });

  it("removes a PIN", async () => {
    await asUser(db, A, () => db.query(`select public.remove_device_pin($1)`, [PHONE]));
    expect(await verify(A, PHONE, "5937")).toBe("none");
  });

  it("is closed to signed-out callers", async () => {
    await expect(asAnon(db, () => db.query(`select public.verify_device_pin($1, '4826')`, [PHONE]))).rejects.toThrow(/permission denied/);
    await expect(asAnon(db, () => db.query(`select public.set_device_pin($1, '4826')`, [PHONE]))).rejects.toThrow(/permission denied/);
  });
});
