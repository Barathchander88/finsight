import { z } from "zod";
import { isIsoDate, type IsoDate } from "@/lib/finance/dates";
import { parseMoney } from "@/lib/finance/money";

/** Currencies offered in Phase 1. All use two minor-unit digits. */
export const SUPPORTED_CURRENCIES = [
  { code: "INR", label: "Indian rupee (₹)" },
  { code: "USD", label: "US dollar ($)" },
  { code: "EUR", label: "Euro (€)" },
  { code: "GBP", label: "British pound (£)" },
  { code: "AED", label: "UAE dirham (AED)" },
  { code: "SGD", label: "Singapore dollar (S$)" },
  { code: "AUD", label: "Australian dollar (A$)" },
  { code: "CAD", label: "Canadian dollar (C$)" },
] as const;

export const currencyCode = z.enum(SUPPORTED_CURRENCIES.map((c) => c.code) as [string, ...string[]]);

export const isoDateString = z
  .string()
  .trim()
  .refine((v) => isIsoDate(v), "Choose a valid date")
  .transform((v) => v as IsoDate);

export const optionalIsoDate = z
  .string()
  .trim()
  .optional()
  .transform((v, ctx) => {
    if (!v) return null;
    if (!isIsoDate(v)) {
      ctx.addIssue({ code: "custom", message: "Choose a valid date" });
      return z.NEVER;
    }
    return v as IsoDate;
  });

interface MoneyFieldOptions {
  allowNegative?: boolean;
  allowZero?: boolean;
  required?: boolean;
}

/** A money text field ("1,23,456.50") parsed to integer paise, never via floats. */
export function moneyField({ allowNegative = false, allowZero = true }: MoneyFieldOptions = {}) {
  return z.string().transform((value, ctx) => {
    const result = parseMoney(value, "INR", { allowNegative, allowZero });
    if (!result.ok) {
      ctx.addIssue({ code: "custom", message: result.error });
      return z.NEVER;
    }
    return result.minor;
  });
}

export function optionalMoneyField(options: MoneyFieldOptions = {}) {
  return z
    .string()
    .optional()
    .transform((value, ctx) => {
      if (!value || value.trim() === "") return null;
      const result = parseMoney(value, "INR", { allowNegative: options.allowNegative, allowZero: options.allowZero ?? true });
      if (!result.ok) {
        ctx.addIssue({ code: "custom", message: result.error });
        return z.NEVER;
      }
      return result.minor;
    });
}

export const uuidString = z.string().uuid("Choose a valid item");

export const optionalUuid = z
  .string()
  .optional()
  .transform((v, ctx) => {
    if (!v || v === "none") return null;
    if (!z.string().uuid().safeParse(v).success) {
      ctx.addIssue({ code: "custom", message: "Choose a valid item" });
      return z.NEVER;
    }
    return v;
  });

/**
 * An id chosen in a form (account, category…). Real records have UUIDs; the
 * development preview's sample records have readable ids like "acc-primary",
 * so forms accept both shapes and the preview can explain instead of erroring.
 * The database still only accepts UUIDs (a bad id fails as "doesn't exist"),
 * and Row Level Security decides whether the id is the caller's.
 */
const RECORD_ID = /^[A-Za-z0-9-]{1,64}$/;
export const recordId = z.string().regex(RECORD_ID, "Choose a valid item");

export const optionalRecordId = z
  .string()
  .optional()
  .transform((v, ctx) => {
    if (!v || v === "none") return null;
    if (!RECORD_ID.test(v)) {
      ctx.addIssue({ code: "custom", message: "Choose a valid item" });
      return z.NEVER;
    }
    return v;
  });

/** Collapse Zod issues into one message per top-level field. */
export function fieldErrors(error: z.ZodError): Record<string, string> {
  const out: Record<string, string> = {};
  for (const issue of error.issues) {
    const key = String(issue.path[0] ?? "form");
    if (!out[key]) out[key] = issue.message;
  }
  return out;
}

export type ActionResult<T = undefined> =
  { ok: true; data?: T; message?: string } | { ok: false; error: string; fieldErrors?: Record<string, string> };
