import { NextRequest, NextResponse } from "next/server";
import { beforeEach, describe, expect, it, vi } from "vitest";

// The proxy's routing for "/" and the sign-in pages, with the Supabase
// session replaced by a fixed answer (signed in as "u1", or signed out).
const session = vi.hoisted(() => ({ userId: null as string | null }));

vi.mock("@/lib/supabase/env", () => ({ isSupabaseConfigured: () => true }));
vi.mock("@/lib/supabase/proxy", () => ({
  updateSession: async () => ({ response: NextResponse.next(), userId: session.userId }),
  carrySession: (_from: NextResponse, to: NextResponse) => to,
}));

const { proxy } = await import("@/proxy");
const run = (path: string) => proxy(new NextRequest(new URL(path, "https://finsightapp.vercel.app")));
const location = (res: Response) => res.headers.get("location")?.replace("https://finsightapp.vercel.app", "");

describe("proxy: home page and sign-in routing", () => {
  beforeEach(() => {
    session.userId = null;
  });

  it("lets signed-out visitors see the public home page", async () => {
    const res = await run("/");
    expect(res.status).toBe(200);
    expect(location(res)).toBeUndefined();
  });

  it("sends signed-in people from / straight to the Overview", async () => {
    session.userId = "u1";
    const res = await run("/");
    expect(res.status).toBe(307);
    expect(location(res)).toBe("/overview");
  });

  it("sends signed-in people past the sign-in page", async () => {
    session.userId = "u1";
    expect(location(await run("/sign-in"))).toBe("/overview");
  });

  it("still guards private pages for signed-out visitors", async () => {
    const res = await run("/overview");
    expect(location(res)).toBe("/sign-in?next=%2Foverview");
  });

  it("lets signed-in people into private pages", async () => {
    session.userId = "u1";
    const res = await run("/overview");
    expect(res.status).toBe(200);
    expect(location(res)).toBeUndefined();
  });
});
