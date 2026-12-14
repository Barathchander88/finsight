import { type NextRequest, NextResponse } from "next/server";
import { HOME_ROUTE, SIGN_IN_ROUTE, isAuthRoute, isProtected } from "@/constants/routes";
import { isAdminId, isAdminPath } from "@/lib/admin/owner";
import {
  cookieOptions,
  DEVICE_COOKIE,
  hashDevice,
  isUnlocked,
  lockDecision,
  PIN_HINT_COOKIE,
  renewUnlock,
  UNLOCK_COOKIE,
  UNLOCK_IDLE_MS,
  UNLOCK_PATH,
  unlockSecret,
} from "@/lib/pin/lock";
import { isSupabaseConfigured } from "@/lib/supabase/env";
import { carrySession, updateSession } from "@/lib/supabase/proxy";

/**
 * Runs before every page and API request:
 * 1. refreshes the Supabase session (cookie + no-store headers),
 * 2. sends signed-out visitors away from private areas,
 * 3. sends signed-in visitors past the sign-in pages,
 * 4. asks for the app-lock PIN on a device that has one (src/lib/pin/lock.ts),
 * 5. hides /admin from everyone but the owner.
 *
 * This is an optimistic gate for navigation. Authorisation is enforced again
 * where data is read (getClaims in the data access layer) and in the database
 * (Row Level Security).
 */
export async function proxy(request: NextRequest) {
  const { pathname, search } = request.nextUrl;

  if (!isSupabaseConfigured()) {
    // Without a project: the setup guide, the development preview and the
    // public sign-in pages (their forms explain that sign-in isn't available).
    if (pathname === "/setup" || pathname.startsWith("/preview") || isAuthRoute(pathname) || pathname === "/check-email") {
      return NextResponse.next();
    }
    if (pathname.startsWith("/api/")) {
      return NextResponse.json({ error: { code: "not_configured", message: "Supabase is not configured" } }, { status: 503 });
    }
    return NextResponse.redirect(new URL("/setup", request.url));
  }

  const { response, userId } = await updateSession(request);
  const redirectTo = (path: string) => carrySession(response, NextResponse.redirect(new URL(path, request.url)));

  // "/" is the public home page for visitors; signed-in people go straight to the app.
  if (pathname === "/") return userId ? redirectTo(HOME_ROUTE) : response;

  // Owner-only admin (src/lib/admin/owner.ts). Anyone else, signed in or not,
  // gets the ordinary "page not found", so the panel's existence isn't revealed.
  // The admin pages and actions check again on the server (requireAdmin).
  if (isAdminPath(pathname)) {
    if (!isAdminId(userId)) {
      return carrySession(response, NextResponse.rewrite(new URL("/admin-unavailable", request.url), { status: 404 }));
    }
    response.headers.set("X-Robots-Tag", "noindex, nofollow");
    response.headers.set("Cache-Control", "private, no-store, max-age=0");
  }

  if (!userId && isProtected(pathname)) {
    if (pathname.startsWith("/api/")) {
      return carrySession(
        response,
        NextResponse.json({ error: { code: "unauthenticated", message: "Sign in to continue" } }, { status: 401 }),
      );
    }
    const next = encodeURIComponent(`${pathname}${search}`);
    return redirectTo(`${SIGN_IN_ROUTE}?next=${next}`);
  }

  if (userId && isAuthRoute(pathname)) return redirectTo(HOME_ROUTE);

  // App lock. The fs_pin cookie is a hint; server actions check the database row.
  if (userId && request.cookies.get(PIN_HINT_COOKIE)?.value === "1") {
    const deviceId = request.cookies.get(DEVICE_COOKIE)?.value;
    const deviceHash = deviceId ? hashDevice(deviceId) : null;
    const secret = unlockSecret();
    const now = Date.now();
    const unlocked = isUnlocked(request.cookies.get(UNLOCK_COOKIE)?.value, { userId, deviceHash, now, secret });
    const decision = lockDecision({ pathname, method: request.method, userId, pinHint: true, unlocked });
    if (decision === "unlock") {
      return redirectTo(`${UNLOCK_PATH}?next=${encodeURIComponent(`${pathname}${search}`)}`);
    }
    if (decision === "locked-api") {
      return carrySession(
        response,
        NextResponse.json({ error: { code: "app_locked", message: "Enter your PIN in FinSight to continue" } }, { status: 423 }),
      );
    }
    // Activity keeps the unlock alive for another 10 minutes.
    if (unlocked && secret && deviceHash) {
      response.cookies.set(UNLOCK_COOKIE, renewUnlock(userId, deviceHash, now, secret), cookieOptions(UNLOCK_IDLE_MS / 1000));
    }
  }

  return response;
}

export const config = {
  matcher: [
    // Everything except static assets and image optimisation.
    "/((?!_next/static|_next/image|\\.well-known/|download/|api/cron/|api/version|favicon.ico|icon.svg|apple-icon.png|robots.txt|sitemap.xml|sw.js|manifest.webmanifest|.*\\.(?:svg|png|jpg|jpeg|gif|webp|ico)$).*)",
  ],
};
