import { expect, test } from "@playwright/test";

test("What's new lists the releases", async ({ page }) => {
  await page.goto("/whats-new");
  await expect(page.getByRole("heading", { name: "What's new" })).toBeVisible();
  await expect(page.getByText("Latest")).toBeVisible();
  await expect(page.getByTestId("built-by")).toHaveText("Built by Viborithm Nexus");
  const width = await page.evaluate(() => document.documentElement.scrollWidth);
  expect(width).toBeLessThanOrEqual(page.viewportSize()!.width);
});

test("sign-in credits the studio, as plain text", async ({ page }) => {
  await page.goto("/sign-in");
  const credit = page.getByTestId("built-by");
  await expect(credit).toHaveText("Built by Viborithm Nexus");
  await expect(credit.locator("a")).toHaveCount(0);
});

test("the version route is public and never cached", async ({ request }) => {
  const res = await request.get("/api/version");
  expect(res.status()).toBe(200);
  expect(res.headers()["cache-control"]).toContain("no-store");
  const body = await res.json();
  expect(body.version).toMatch(/^\d{4}\.\d{2}\.\d{2}/);
});

// The update check runs in production builds only (as on the live site):
// E2E_PROD=1 E2E_PORT=<port of `next start`> pnpm exec playwright test updates
test.describe("new version pop-up", () => {
  test.skip(process.env.E2E_PROD !== "1", "production build only");

  test("offers the new version, and Later hides it until the app is reopened", async ({ page }) => {
    await page.route("**/api/version", (route) =>
      route.fulfill({ json: { version: "9999.01.01", title: "Test release", notes: ["Something new"] } }),
    );
    await page.goto("/sign-in");
    const dialog = page.getByTestId("update-dialog");
    await expect(dialog).toBeVisible({ timeout: 10_000 });
    await expect(dialog.getByText("A new version of FinSight is ready")).toBeVisible();
    await expect(dialog.getByText("Something new")).toBeVisible();
    await dialog.getByRole("button", { name: "Later" }).click();
    await expect(dialog).toBeHidden();
    await page.reload();
    await page.waitForTimeout(5000);
    await expect(page.getByTestId("update-dialog")).toBeHidden();
  });

  test("Update now reloads the page", async ({ page }) => {
    await page.route("**/api/version", (route) => route.fulfill({ json: { version: "9999.01.01", title: "Test release", notes: [] } }));
    await page.goto("/sign-in");
    await expect(page.getByTestId("update-dialog")).toBeVisible({ timeout: 10_000 });
    const reloaded = page.waitForEvent("load");
    await page.getByRole("button", { name: "Update now" }).click();
    await reloaded;
  });

  test("stays hidden when the app is already up to date", async ({ page }) => {
    await page.goto("/sign-in");
    await page.waitForTimeout(5000);
    await expect(page.getByTestId("update-dialog")).toBeHidden();
  });
});
