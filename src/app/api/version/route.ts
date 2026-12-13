import { NextResponse } from "next/server";
import { CURRENT_RELEASE } from "@/lib/releases";

/**
 * The version this deployment serves. Public and personal-data free: open apps
 * compare it with their own to offer "New version ready". Never cached.
 */
export function GET() {
  return NextResponse.json(
    { version: CURRENT_RELEASE.version, title: CURRENT_RELEASE.title, notes: CURRENT_RELEASE.notes },
    { headers: { "Cache-Control": "no-store, max-age=0" } },
  );
}
