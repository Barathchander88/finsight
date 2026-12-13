import type { MetadataRoute } from "next";
import { PUBLIC_ORIGIN } from "@/lib/site";

/**
 * Crawlers may read every page: private pages answer with a sign-in redirect
 * and a noindex tag, which they can only see if they are allowed in. The API
 * and the development preview are kept out.
 */
export default function robots(): MetadataRoute.Robots {
  return {
    rules: [{ userAgent: "*", allow: "/", disallow: ["/api/", "/preview"] }],
    sitemap: `${PUBLIC_ORIGIN}/sitemap.xml`,
    host: PUBLIC_ORIGIN,
  };
}
