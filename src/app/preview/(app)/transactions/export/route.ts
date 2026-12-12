import { type NextRequest, NextResponse } from "next/server";
import { transactionsCsvResponse } from "@/app/api/v1/transactions/export/csv-response";
import { demoWorkspace } from "@/lib/dev/demo-data";
import { isPreviewEnabled } from "@/lib/dev/preview";
import { DEFAULT_TIMEZONE, todayIn } from "@/lib/finance/dates";

/** GET /preview/transactions/export — the sample transactions as CSV. Development preview only. */
export async function GET(request: NextRequest) {
  if (!isPreviewEnabled()) return NextResponse.json({ error: { code: "not_found", message: "Not found" } }, { status: 404 });
  const params = Object.fromEntries(request.nextUrl.searchParams.entries());
  return transactionsCsvResponse(demoWorkspace(todayIn(DEFAULT_TIMEZONE)), params);
}
