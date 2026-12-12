import { type NextRequest, NextResponse } from "next/server";
import { getProfile, getSessionUser } from "@/lib/auth/dal";
import { demoWorkspace } from "@/lib/dev/demo-data";
import { isPreviewEnabled } from "@/lib/dev/preview";
import { DEFAULT_TIMEZONE, todayIn } from "@/lib/finance/dates";
import type { Workspace } from "@/lib/workspace/types";
import { loadWorkspace } from "@/services/workspace";
import { transactionsCsvResponse } from "./csv-response";

/**
 * GET /api/v1/transactions/export — the signed-in user's transactions as CSV,
 * with the same filters as the Transactions page (search params). Read through
 * Row Level Security as the caller. Cells that look like spreadsheet formulas
 * are neutralised by toCsv. `?preview=1` exports the sample data, and only
 * when the development preview is enabled (the preview itself links to
 * /preview/transactions/export, which works without Supabase).
 */
export async function GET(request: NextRequest) {
  const params = Object.fromEntries(request.nextUrl.searchParams.entries());
  let workspace: Workspace;

  if (params.preview === "1") {
    if (!isPreviewEnabled()) return NextResponse.json({ error: { code: "not_found", message: "Not found" } }, { status: 404 });
    workspace = demoWorkspace(todayIn(DEFAULT_TIMEZONE));
  } else {
    const user = await getSessionUser();
    if (!user) return NextResponse.json({ error: { code: "unauthenticated", message: "Sign in to continue" } }, { status: 401 });
    const profile = await getProfile();
    if (!profile)
      return NextResponse.json({ error: { code: "not_onboarded", message: "Finish setting up your profile first" } }, { status: 403 });
    try {
      workspace = await loadWorkspace(user.id, profile);
    } catch {
      return NextResponse.json(
        { error: { code: "export_failed", message: "Your transactions couldn't be read. Try again." } },
        { status: 500 },
      );
    }
  }

  return transactionsCsvResponse(workspace, params);
}
