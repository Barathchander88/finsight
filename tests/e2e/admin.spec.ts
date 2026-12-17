import { expect, test } from "@playwright/test";

// /admin is for the owner only. Everyone else, signed in or not, gets the
// ordinary "page not found", with nothing that hints at the panel.
async function supabaseConnected(request: import("@playwright/test").APIRequestContext) {
  return (await request.get("/api/v1/me/export")).status() !== 503;
}

const ADMIN_PATHS = [
  "/admin",
  "/admin/users",
  "/admin/users/00000000-0000-4000-8000-000000000000",
  "/admin/analytics",
  "/admin/feedback",
  "/admin/notifications",
  "/admin/subscriptions",
  "/admin/system-health",
  "/admin/audit-logs",
  "/admin/settings",
  // Encoded forms open the same pages, so they must get the same 404.
  "/%61dmin",
  "/admin%2Fusers",
  "/%61dmin/settings",
  "/%2561dmin/audit-logs",
];

test("signed-out visitors get a plain 404 for every admin page", async ({ request }) => {
  test.skip(!(await supabaseConnected(request)), "needs a Supabase project");
  for (const path of ADMIN_PATHS) {
    const res = await request.get(path, { maxRedirects: 0 });
    expect(res.status(), path).toBe(404);
    const html = await res.text();
    for (const leak of ["FinSight admin", "Admin log", "Announcements", "System health", "admin_"])
      expect(html, `${path} ${leak}`).not.toContain(leak);
  }
});

test("the 404 page is the ordinary one", async ({ page, request }) => {
  test.skip(!(await supabaseConnected(request)), "needs a Supabase project");
  const res = await page.goto("/admin");
  expect(res?.status()).toBe(404);
  await expect(page).toHaveURL(/\/admin$/);
  await expect(page.getByRole("navigation", { name: "Admin" })).toHaveCount(0);
});

test("admin server actions refuse non-owners", async ({ request }) => {
  test.skip(!(await supabaseConnected(request)), "needs a Supabase project");
  // A POST to an admin page is answered by the same 404 before any action runs.
  const res = await request.post("/admin/settings", { data: "{}", headers: { "content-type": "text/plain" }, maxRedirects: 0 });
  expect(res.status()).toBe(404);
});
