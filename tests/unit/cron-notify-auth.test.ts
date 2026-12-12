import { afterEach, describe, expect, it, vi } from "vitest";
import { GET } from "@/app/api/cron/notify/route";

afterEach(() => vi.unstubAllEnvs());

const call = (auth?: string) =>
  GET(new Request("http://localhost/api/cron/notify", auth ? { headers: { authorization: auth } } : undefined));

describe("/api/cron/notify", () => {
  it("refuses callers without the scheduler's secret", async () => {
    vi.stubEnv("CRON_SECRET", "s3cret-value-for-tests");
    expect((await call()).status).toBe(401);
    expect((await call("Bearer wrong")).status).toBe(401);
    expect((await call("s3cret-value-for-tests")).status).toBe(401);
  });

  it("refuses everyone when no secret is configured", async () => {
    vi.stubEnv("CRON_SECRET", "");
    expect((await call("Bearer ")).status).toBe(401);
  });

  it("lets the scheduler through, then needs the server key", async () => {
    vi.stubEnv("CRON_SECRET", "s3cret-value-for-tests");
    vi.stubEnv("SUPABASE_SECRET_KEY", "");
    vi.stubEnv("SUPABASE_SERVICE_ROLE_KEY", "");
    const res = await call("Bearer s3cret-value-for-tests");
    expect(res.status).toBe(503);
    expect((await res.json()).error.code).toBe("not_configured");
  });
});
