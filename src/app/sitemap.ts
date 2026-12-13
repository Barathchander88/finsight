import type { MetadataRoute } from "next";
import { CURRENT_RELEASE } from "@/lib/releases";
import { PUBLIC_ORIGIN } from "@/lib/site";

/**
 * Only the public pages. Release dates double as "last changed". The home
 * address has no trailing slash, the form Next.js writes in its canonical link.
 */
export default function sitemap(): MetadataRoute.Sitemap {
  const released = new Date(`${CURRENT_RELEASE.version.split(".").slice(0, 3).join("-")}T00:00:00+05:30`);
  return [
    { url: PUBLIC_ORIGIN, lastModified: released, changeFrequency: "monthly", priority: 1 },
    { url: `${PUBLIC_ORIGIN}/whats-new`, lastModified: released, changeFrequency: "weekly", priority: 0.5 },
  ];
}
