/**
 * Who may open /admin: the owner list (FINSIGHT_ADMIN_USER_IDS) and the
 * proxy's gate. Everyone else, signed in or not, gets the ordinary 404.
 */
import { NextRequest, NextResponse } from "next/server";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { isAdminId, isAdminPath, parseAdminIds } from "@/lib/admin/owner";

const OWNER = "1b2c3d4e-5f60-4a7b-8c9d-0e1f2a3b4c5d";
const OTHER = "9f8e7d6c-5b4a-4392-8170-6f5e4d3c2b1a";

const session = vi.hoisted(() => ({ userId: null as string | null }));
vi.mock("@/lib/supabase/env", () => ({ isSupabaseConfigured: () => true }));
vi.mock("@/lib/supabase/proxy", () => ({
  updateSession: async () => ({ response: NextResponse.next(), userId: session.userId }),
  carrySession: (_from: NextResponse, to: NextResponse) => to,
}));
const { proxy } = await import("@/proxy");
const run = (path: string) => proxy(new NextRequest(new URL(path, "https://finsightapp.vercel.app")));

afterEach(() => vi.unstubAllEnvs());

describe("owner list", () => {
  it("accepts UUIDs only and ignores everything else", () => {
    expect([...parseAdminIds(` ${OWNER.toUpperCase()} , not-a-uuid, owner@example.com,,${OTHER}`)]).toEqual([OWNER, OTHER]);
  });

  it("fails closed when unset, empty or malformed", () => {
    expect(isAdminId(OWNER, undefined)).toBe(false);
    expect(isAdminId(OWNER, "")).toBe(false);
    expect(isAdminId(OWNER, "owner@example.com")).toBe(false);
    expect(isAdminId(null, OWNER)).toBe(false);
    expect(isAdminId("", OWNER)).toBe(false);
  });

  it("matches the owner's id, case-insensitively, and no one else", () => {
    expect(isAdminId(OWNER, OWNER)).toBe(true);
    expect(isAdminId(OWNER.toUpperCase(), OWNER)).toBe(true);
    expect(isAdminId(OTHER, OWNER)).toBe(false);
  });

  it("knows which paths are admin paths", () => {
    expect(isAdminPath("/admin")).toBe(true);
    expect(isAdminPath("/admin/users/abc")).toBe(true);
    expect(isAdminPath("/administrator")).toBe(false);
    expect(isAdminPath("/admin-unavailable")).toBe(false);
    expect(isAdminPath("/settings")).toBe(false);
  });

  it("sees through encoded, doubled and differently-cased admin paths", () => {
    for (const path of [
      "/%61dmin",
      "/%2561dmin",
      "/admin%2Fusers",
      "/%61dmin/settings",
      "//admin",
      "/ADMIN",
      "/Admin/Users",
      "/%5Cadmin",
    ]) {
      expect(isAdminPath(path), path).toBe(true);
    }
    for (const path of ["/%61dmin-unavailable", "/administrator", "/%E0%A4%A", "/overview%2Fadmin"]) {
      expect(isAdminPath(path), path).toBe(false);
    }
  });
});

describe("proxy: /admin gate", () => {
  beforeEach(() => {
    session.userId = null;
    vi.stubEnv("FINSIGHT_ADMIN_USER_IDS", OWNER);
  });

  it("shows signed-out visitors a plain 404, not a sign-in redirect", async () => {
    for (const path of ["/admin", "/admin/users", "/admin/settings"]) {
      const res = await run(path);
      expect(res.status, path).toBe(404);
      expect(res.headers.get("location"), path).toBeNull();
      expect(res.headers.get("x-middleware-rewrite"), path).toContain("/admin-unavailable");
    }
  });

  it("gives encoded admin paths the same 404 (they open admin pages too)", async () => {
    for (const path of ["/%61dmin", "/admin%2Fusers", "/%61dmin/settings"]) {
      expect((await run(path)).status, path).toBe(404);
    }
    session.userId = OTHER;
    expect((await run("/%61dmin/audit-logs")).status).toBe(404);
  });

  it("shows other signed-in people the same 404", async () => {
    session.userId = OTHER;
    const res = await run("/admin/users");
    expect(res.status).toBe(404);
  });

  it("lets the owner through, marked noindex and no-store", async () => {
    session.userId = OWNER;
    const res = await run("/admin");
    expect(res.status).toBe(200);
    expect(res.headers.get("x-middleware-rewrite")).toBeNull();
    expect(res.headers.get("x-robots-tag")).toBe("noindex, nofollow");
    expect(res.headers.get("cache-control")).toContain("no-store");
  });

  it("closes the panel for everyone when the owner list is empty", async () => {
    vi.stubEnv("FINSIGHT_ADMIN_USER_IDS", "");
    session.userId = OWNER;
    expect((await run("/admin")).status).toBe(404);
  });

  it("leaves ordinary pages alone", async () => {
    session.userId = OTHER;
    expect((await run("/overview")).status).toBe(200);
  });
});
