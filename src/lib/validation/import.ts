/**
 * The import request the browser sends. It carries the raw file text and the
 * column mapping, never amounts: the server parses and validates every row
 * itself with the same functions the preview used.
 */
import { z } from "zod";
import { IMPORT_DATE_FORMATS } from "@/lib/csv/import";
import { MAX_CSV_BYTES } from "@/lib/csv/csv";

const column = z.number().int().min(0).max(200).nullable();

export const importMappingSchema = z.object({
  date: column,
  description: column,
  amountMode: z.enum(["signed", "split"]),
  amount: column,
  debit: column,
  credit: column,
  reference: column,
  category: column,
  dateFormat: z.enum(IMPORT_DATE_FORMATS),
  outflowSign: z.enum(["negative", "positive"]),
});

const lineList = z.array(z.number().int().min(2).max(100_000)).max(5000);

export const importRequestSchema = z
  .object({
    accountId: z.string().uuid("Choose an account"),
    filename: z
      .string()
      .trim()
      .min(1)
      .max(200)
      .transform((v) => v.replace(/[\u0000-\u001f]/g, "")),
    csv: z
      .string()
      .min(1, "The file is empty")
      .refine((v) => new TextEncoder().encode(v).byteLength <= MAX_CSV_BYTES, "Files can be up to 2 MB"),
    mapping: importMappingSchema,
    /** Valid rows the user unticked. */
    excludedLines: lineList.default([]),
    /** Possible duplicates the user chose to import anyway. */
    includedDuplicateLines: lineList.default([]),
  })
  .superRefine((v, ctx) => {
    if (v.mapping.date === null) ctx.addIssue({ code: "custom", path: ["mapping", "date"], message: "Choose the date column" });
    if (v.mapping.amountMode === "signed" && v.mapping.amount === null)
      ctx.addIssue({ code: "custom", path: ["mapping", "amount"], message: "Choose the amount column" });
    if (v.mapping.amountMode === "split" && (v.mapping.debit === null || v.mapping.credit === null)) {
      ctx.addIssue({ code: "custom", path: ["mapping", "debit"], message: "Choose both the debit and credit columns" });
    }
  });

export type ImportRequest = z.input<typeof importRequestSchema>;

/** Apply the user's ticks to validated rows: rows with errors are never imported. */
export function selectRows<T extends { line: number; include: boolean; errors: string[]; duplicate: unknown }>(
  rows: readonly T[],
  excludedLines: readonly number[],
  includedDuplicateLines: readonly number[],
): T[] {
  const excluded = new Set(excludedLines);
  const dupes = new Set(includedDuplicateLines);
  return rows.filter((r) => r.errors.length === 0 && !excluded.has(r.line) && (r.include || (r.duplicate !== null && dupes.has(r.line))));
}
