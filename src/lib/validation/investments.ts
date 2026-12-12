/** Schemas for investment holdings. Values are user-entered, never fetched. */
import { z } from "zod";
import { ASSET_TYPES, type AssetType } from "@/lib/data/rows";
import { isoDateString, moneyField, optionalIsoDate, optionalMoneyField } from "./common";

export const ASSET_TYPE_LABELS: Record<AssetType, string> = {
  mutual_fund: "Mutual fund",
  stock: "Stock",
  etf: "ETF",
  fixed_deposit: "Fixed deposit",
  gold: "Gold",
  bond: "Bond",
  crypto: "Crypto",
  other: "Other",
};

/** Units as an exact decimal string (up to 8 places), never a float. */
export const unitsField = z
  .string()
  .trim()
  .optional()
  .transform((v, ctx) => {
    if (!v) return null;
    const clean = v.replace(/,/g, "");
    if (!/^\d{1,16}(\.\d{1,8})?$/.test(clean) || /^0+(\.0+)?$/.test(clean)) {
      ctx.addIssue({ code: "custom", message: "Enter units like 38.4271 (up to 8 decimals)" });
      return z.NEVER;
    }
    return clean;
  });

export const holdingFormSchema = z
  .object({
    name: z.string().trim().min(1, "Name the investment").max(120, "Keep it under 120 characters"),
    assetType: z.enum(ASSET_TYPES),
    institution: z.string().trim().max(120).optional(),
    invested: moneyField(),
    currentValue: optionalMoneyField(),
    valuationDate: optionalIsoDate,
    units: unitsField,
    investmentDate: optionalIsoDate,
    notes: z.string().trim().max(1000, "Keep it under 1,000 characters").optional(),
  })
  .superRefine((v, ctx) => {
    if (v.currentValue !== null && !v.valuationDate) {
      ctx.addIssue({ code: "custom", path: ["valuationDate"], message: "Say when this value was checked" });
    }
    if (v.currentValue === null && v.valuationDate) {
      ctx.addIssue({ code: "custom", path: ["currentValue"], message: "Enter the value on this date, or clear the date" });
    }
  })
  .transform((v) => ({
    investment_name: v.name,
    asset_type: v.assetType,
    institution: v.institution || null,
    invested_amount_minor: v.invested,
    current_value_minor: v.currentValue,
    valuation_date: v.currentValue === null ? null : v.valuationDate,
    units: v.units,
    investment_date: v.investmentDate,
    notes: v.notes || null,
  }));

export type HoldingFormInput = z.input<typeof holdingFormSchema>;

export const valuationFormSchema = z
  .object({
    currentValue: moneyField(),
    valuationDate: isoDateString,
  })
  .transform((v) => ({ current_value_minor: v.currentValue, valuation_date: v.valuationDate }));

export type ValuationFormInput = z.input<typeof valuationFormSchema>;
