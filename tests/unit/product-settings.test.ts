import { describe, expect, it } from "vitest";
import { DEFAULT_PRODUCT_SETTINGS, parseProductSettings, visibleBanner } from "@/lib/settings/product-settings";
import { broadcastSchema, feedbackSchema, settingUpdateSchema } from "@/lib/validation/admin";

describe("product settings", () => {
  it("falls back to FinSight's original behaviour when nothing can be read", () => {
    expect(parseProductSettings(null)).toEqual(DEFAULT_PRODUCT_SETTINGS);
    expect(DEFAULT_PRODUCT_SETTINGS).toMatchObject({ signupsOpen: true, aiPaused: false, pushPaused: false });
    expect(DEFAULT_PRODUCT_SETTINGS.announcementBanner.enabled).toBe(false);
  });

  it("reads each switch and ignores bad or unknown values", () => {
    const s = parseProductSettings([
      { key: "signups_open", value: false },
      { key: "ai_paused", value: "yes" },
      { key: "push_paused", value: true },
      { key: "mystery", value: true },
      { key: "announcement_banner", value: { enabled: true, message: "Maintenance at 10", tone: "warning" } },
    ]);
    expect(s).toMatchObject({ signupsOpen: false, aiPaused: false, pushPaused: true });
    expect(visibleBanner(s)).toEqual({ enabled: true, message: "Maintenance at 10", tone: "warning" });
  });

  it("hides a banner that is off or empty, and rejects a malformed one", () => {
    expect(
      visibleBanner(parseProductSettings([{ key: "announcement_banner", value: { enabled: true, message: "  ", tone: "info" } }])),
    ).toBeNull();
    expect(
      parseProductSettings([{ key: "announcement_banner", value: { enabled: true, message: "x", tone: "loud" } }]).announcementBanner
        .enabled,
    ).toBe(false);
  });
});

describe("admin input validation", () => {
  it("accepts only known settings with the right value types", () => {
    expect(settingUpdateSchema.safeParse({ key: "signups_open", value: false }).success).toBe(true);
    expect(settingUpdateSchema.safeParse({ key: "signups_open", value: "false" }).success).toBe(false);
    expect(settingUpdateSchema.safeParse({ key: "is_admin", value: true }).success).toBe(false);
    expect(
      settingUpdateSchema.safeParse({ key: "announcement_banner", value: { enabled: true, message: "x".repeat(281), tone: "info" } })
        .success,
    ).toBe(false);
  });

  it("keeps announcement links inside FinSight", () => {
    const base = { title: "Hello", body: "", audience: "all", sendPush: false };
    expect(broadcastSchema.safeParse({ ...base, link: "/whats-new" }).success).toBe(true);
    expect(broadcastSchema.parse({ ...base, link: "" }).link).toBeNull();
    for (const link of ["https://evil.example", "//evil.example", "javascript:alert(1)", "/a b"]) {
      expect(broadcastSchema.safeParse({ ...base, link }).success, link).toBe(false);
    }
  });

  it("checks feedback length and kind", () => {
    expect(feedbackSchema.safeParse({ kind: "bug", message: "The chart is empty" }).success).toBe(true);
    expect(feedbackSchema.safeParse({ kind: "bug", message: "hi" }).success).toBe(false);
    expect(feedbackSchema.safeParse({ kind: "spam", message: "The chart is empty" }).success).toBe(false);
    expect(feedbackSchema.parse({ kind: "idea", message: "Add a dark chart", page: "https://x" }).page).toBeNull();
  });
});
