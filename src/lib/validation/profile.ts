import { z } from "zod";
import { DATE_FORMATS } from "@/lib/finance/dates";
import { currencyCode } from "./common";

export const DEFAULT_PERIOD_OPTIONS = [
  "this-month",
  "previous-month",
  "last-3-months",
  "last-6-months",
  "this-year",
  "financial-year",
] as const;

export const NUMBER_FORMATS = [
  { value: "en-IN", label: "1,23,456.78 (Indian)" },
  { value: "en-US", label: "123,456.78 (International)" },
  { value: "en-GB", label: "123,456.78 (UK)" },
] as const;

export function isValidTimeZone(value: string): boolean {
  try {
    new Intl.DateTimeFormat("en-US", { timeZone: value });
    return true;
  } catch {
    return false;
  }
}

export const timeZoneField = z.string().trim().min(1).max(64).refine(isValidTimeZone, "Choose a valid timezone");

export const profileBasicsSchema = z.object({
  fullName: z.string().trim().min(1, "Tell us what to call you").max(120),
  currency: currencyCode,
  timezone: timeZoneField,
  defaultPeriod: z.enum(DEFAULT_PERIOD_OPTIONS),
  fiscalYearStartMonth: z.coerce.number().int().min(1).max(12),
});
export type ProfileBasicsInput = z.input<typeof profileBasicsSchema>;

export const preferencesSchema = z.object({
  currency: currencyCode,
  timezone: timeZoneField,
  dateFormat: z.enum(DATE_FORMATS as unknown as [string, ...string[]]),
  numberFormat: z.enum(["en-IN", "en-US", "en-GB"]),
  defaultPeriod: z.enum(DEFAULT_PERIOD_OPTIONS),
  fiscalYearStartMonth: z.coerce.number().int().min(1).max(12),
});
export type PreferencesInput = z.input<typeof preferencesSchema>;

export const profileNameSchema = z.object({
  fullName: z.string().trim().min(1, "Tell us what to call you").max(120),
});

export const themeSchema = z.enum(["light", "dark", "system"]);

export const aiPreferencesSchema = z
  .object({
    enabled: z.boolean(),
    consent: z.boolean(),
    provider: z.enum(["anthropic", "openai"]),
    retention: z.enum(["none", "30_days", "90_days", "until_deleted"]),
  })
  .refine((v) => !v.enabled || v.consent, {
    path: ["consent"],
    message: "Agree to sharing summarised figures before switching AI analysis on",
  });
export type AiPreferencesInput = z.input<typeof aiPreferencesSchema>;
