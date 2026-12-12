import "server-only";

import { NextResponse } from "next/server";
import { toCsv } from "@/lib/csv/csv";
import { parseTransactionFilters } from "@/lib/transactions/query";
import { EXPORT_HEADERS, exportFilename, exportRows } from "@/lib/views/transactions";
import type { Workspace } from "@/lib/workspace/types";

/** The filtered transactions of a workspace as a CSV download. */
export function transactionsCsvResponse(workspace: Workspace, params: Record<string, string>): NextResponse {
  const filters = parseTransactionFilters(params);
  const csv = toCsv(EXPORT_HEADERS, exportRows(workspace, filters));
  return new NextResponse(csv, {
    headers: {
      "content-type": "text/csv; charset=utf-8",
      "content-disposition": `attachment; filename="${exportFilename(workspace.settings.today, filters)}"`,
      "cache-control": "no-store",
      "x-content-type-options": "nosniff",
    },
  });
}
