/**
 * App-lock PIN rules, shared by the Settings form and the server actions. The
 * database function set_device_pin enforces the same rules again.
 */
import { z } from "zod";

const RUNS = new Set(["0123", "1234", "2345", "3456", "4567", "5678", "6789", "3210", "4321", "5432", "6543", "7654", "8765", "9876"]);

/** All one digit (1111) or a straight run (1234, 4321): too easy to guess. */
export function isTrivialPin(pin: string): boolean {
  return /^(\d)\1{3}$/.test(pin) || RUNS.has(pin);
}

export const pinField = z
  .string()
  .trim()
  .regex(/^\d{4}$/, "Use exactly 4 digits");

export const pinSetupSchema = z.object({ pin: pinField, confirm: z.string().trim() }).superRefine((v, ctx) => {
  if (/^\d{4}$/.test(v.pin) && isTrivialPin(v.pin))
    ctx.addIssue({ code: "custom", path: ["pin"], message: "That PIN is too easy to guess. Choose another" });
  if (v.confirm !== v.pin) ctx.addIssue({ code: "custom", path: ["confirm"], message: "The two PINs don't match" });
});

export type PinSetupInput = z.input<typeof pinSetupSchema>;

/** Where to go after unlocking: a same-site path only. */
export const unlockRequestSchema = z.object({
  pin: pinField,
  next: z.string().max(500).optional(),
});
