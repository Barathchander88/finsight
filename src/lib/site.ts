/**
 * The public address search engines and link previews should use. One host
 * only, so canonical links, the sitemap and share images never point at a
 * per-deployment vercel.app URL.
 */
export const PUBLIC_ORIGIN = "https://finsightapp.vercel.app";

/** For search results and link previews: about 150 characters. */
export const SITE_DESCRIPTION =
  "See what’s safe to spend until pay day, your money health score and whether you can afford it, from your own records. Every figure shows its sum.";

/** The longer description, for structured data. */
export const SITE_SUMMARY =
  "FinSight is a personal-finance app for India. It shows what's safe to spend until pay day, a 0–100 money health score and whether you can afford something, worked out from your own records with every figure showing its sum.";
