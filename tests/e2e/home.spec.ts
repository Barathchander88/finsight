import { expect, test } from "@playwright/test";

// The public home page and what search engines read. Without a Supabase
// project every page goes to /setup, so the home page checks need one.
async function supabaseConnected(request: import("@playwright/test").APIRequestContext) {
  return (await request.get("/api/v1/me/export")).status() !== 503;
}

test("visitors get the public home page, open to search engines", async ({ page, request }) => {
  test.skip(!(await supabaseConnected(request)), "needs a Supabase project");
  await page.goto("/");
  await expect(page).toHaveURL(/\/$/);
  await expect(page.getByRole("heading", { level: 1, name: /Know where your money stands/ })).toBeVisible();
  await expect(page.getByRole("link", { name: "Create your account" }).first()).toHaveAttribute("href", "/sign-up");
  await expect(page.locator('meta[name="robots"]')).toHaveAttribute("content", "index, follow");
  await expect(page.locator('link[rel="canonical"]')).toHaveAttribute("href", "https://finsightapp.vercel.app");
  await expect(page.locator('meta[property="og:image"]').first()).toHaveAttribute("content", /opengraph-image/);
  await expect(page.getByTestId("built-by")).toHaveText("Built by Viborithm Nexus");

  // One form of the home address everywhere: canonical, og:url, structured data, sitemap.
  await expect(page.locator('meta[property="og:url"]')).toHaveAttribute("content", "https://finsightapp.vercel.app");
  const ld = JSON.parse((await page.locator('script[type="application/ld+json"]').textContent()) ?? "{}");
  const types = ld["@graph"].map((node: { "@type": string }) => node["@type"]);
  expect(types).toEqual(["SoftwareApplication", "FAQPage"]);
  expect(ld["@graph"][0].url).toBe("https://finsightapp.vercel.app");
  // Every FAQ answer in the structured data is also on the page.
  for (const q of ld["@graph"][1].mainEntity) await expect(page.getByText(q.name, { exact: true })).toBeVisible();

  const width = await page.evaluate(() => document.documentElement.scrollWidth);
  expect(width).toBeLessThanOrEqual(page.viewportSize()!.width);
});

test("private and sign-in pages stay out of search", async ({ page, request }) => {
  test.skip(!(await supabaseConnected(request)), "needs a Supabase project");
  await page.goto("/sign-in");
  await expect(page.locator('meta[name="robots"]')).toHaveAttribute("content", "noindex, nofollow");
  await page.goto("/whats-new");
  await expect(page.locator('meta[name="robots"]')).toHaveAttribute("content", "index, follow");
  await expect(page.locator('meta[property="og:url"]')).toHaveAttribute("content", "https://finsightapp.vercel.app/whats-new");
  // Setting openGraph on a page replaces the inherited share image, so check it survived.
  await expect(page.locator('meta[property="og:image"]')).toHaveAttribute("content", /opengraph-image\.png/);
});

test("robots.txt and the sitemap list only public pages", async ({ request }) => {
  const robots = await (await request.get("/robots.txt")).text();
  expect(robots).toContain("Disallow: /api/");
  expect(robots).toContain("Sitemap: https://finsightapp.vercel.app/sitemap.xml");

  const sitemap = await request.get("/sitemap.xml");
  expect(sitemap.status()).toBe(200);
  const urls = [...(await sitemap.text()).matchAll(/<loc>([^<]+)<\/loc>/g)].map((m) => m[1]);
  expect(urls).toEqual(["https://finsightapp.vercel.app", "https://finsightapp.vercel.app/whats-new"]);
});
