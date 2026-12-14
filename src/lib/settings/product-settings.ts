/**
 * App-wide switches the owner changes in /admin/settings (table
 * public.product_settings). Pure: parsing and defaults only, so it is unit
 * tested. The defaults are exactly how FinSight behaved before the switches
 * existed, and they apply whenever the table can't be read.
 */
import { z } from "zod";

export const bannerSchema = z.object({
  enabled: z.boolean(),
  message: z.string().trim().max(280, "Keep the banner under 280 characters."),
  tone: z.enum(["info", "warning"]),
});

export type AnnouncementBanner = z.infer<typeof bannerSchema>;

export interface ProductSettings {
  announcementBanner: AnnouncementBanner;
  signupsOpen: boolean;
  aiPaused: boolean;
  pushPaused: boolean;
}

export const DEFAULT_PRODUCT_SETTINGS: ProductSettings = {
  announcementBanner: { enabled: false, message: "", tone: "info" },
  signupsOpen: true,
  aiPaused: false,
  pushPaused: false,
};

export const SETTING_KEYS = ["announcement_banner", "signups_open", "ai_paused", "push_paused"] as const;
export type SettingKey = (typeof SETTING_KEYS)[number];

/** Builds settings from table rows; unknown keys and bad values fall back to defaults. */
export function parseProductSettings(rows: ReadonlyArray<{ key: string; value: unknown }> | null | undefined): ProductSettings {
  const out: ProductSettings = { ...DEFAULT_PRODUCT_SETTINGS, announcementBanner: { ...DEFAULT_PRODUCT_SETTINGS.announcementBanner } };
  for (const row of rows ?? []) {
    switch (row.key) {
      case "announcement_banner": {
        const parsed = bannerSchema.safeParse(row.value);
        if (parsed.success) out.announcementBanner = parsed.data;
        break;
      }
      case "signups_open":
        if (typeof row.value === "boolean") out.signupsOpen = row.value;
        break;
      case "ai_paused":
        if (typeof row.value === "boolean") out.aiPaused = row.value;
        break;
      case "push_paused":
        if (typeof row.value === "boolean") out.pushPaused = row.value;
        break;
    }
  }
  return out;
}

/** The banner to show, or null when it is off or empty. */
export function visibleBanner(settings: ProductSettings): AnnouncementBanner | null {
  const b = settings.announcementBanner;
  return b.enabled && b.message.trim() ? b : null;
}
