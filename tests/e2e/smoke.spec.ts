import { expect, test } from "@playwright/test";

// These run against an instance either with or without a Supabase project
// connected. The export API tells the two apart: 503 "not_configured" means
// no project; anything else means one is connected and sign-in guards pages.
async function supabaseConnected(request: import("@playwright/test").APIRequestContext) {
  return (await request.get("/api/v1/me/export")).status() !== 503;
}

test("private pages send signed-out visitors away", async ({ page, request }) => {
  await page.goto("/overview");
  if (await supabaseConnected(request)) {
    await expect(page).toHaveURL(/\/sign-in\?next=%2Foverview$/);
  } else {
    await expect(page).toHaveURL(/\/setup$/);
    await expect(page.getByRole("heading", { name: "Connect a Supabase project" })).toBeVisible();
  }
});

test("the API refuses signed-out callers", async ({ request }) => {
  const response = await request.get("/api/v1/me/export");
  if (response.status() === 503) {
    expect((await response.json()).error.code).toBe("not_configured");
  } else {
    expect(response.status()).toBe(401);
  }
});

test("pages carry security headers", async ({ request }) => {
  const response = await request.get("/setup");
  const headers = response.headers();
  expect(headers["content-security-policy"]).toContain("frame-ancestors 'none'");
  expect(headers["x-content-type-options"]).toBe("nosniff");
  expect(headers["x-frame-options"]).toBe("DENY");
  expect(headers["referrer-policy"]).toBe("strict-origin-when-cross-origin");
  expect(headers["x-powered-by"]).toBeUndefined();
});

test("sign-in validates before sending anything", async ({ page }) => {
  await page.goto("/sign-in");
  await expect(page.getByRole("heading", { name: "Welcome back" })).toBeVisible();
  await page.getByRole("button", { name: "Sign in" }).click();
  await expect(page.getByText("Enter a valid email address")).toBeVisible();
  await expect(page.getByText("Enter your password")).toBeVisible();

  const password = page.getByLabel("Password", { exact: true });
  await password.fill("secret");
  await expect(password).toHaveAttribute("type", "password");
  await page.getByRole("button", { name: "Show password" }).click();
  await expect(password).toHaveAttribute("type", "text");
});

test("sign-up shows the password rules as they are met", async ({ page }) => {
  await page.goto("/sign-up");
  await page.getByLabel("Password", { exact: true }).fill("Abcdefghij1");
  const rules = page.getByRole("list", { name: "Password requirements" });
  await expect(rules.getByText("(met)")).toHaveCount(4);
});

test.describe("development preview", () => {
  test("the overview is calculated from the sample records", async ({ page }) => {
    await page.goto("/preview");
    // Screen-reader text is the exact amount in words, so it doubles as a precise check.
    const amount = (region: string, text: string) =>
      expect(page.getByRole("region", { name: region }).getByText(text, { exact: true }).first()).toBeAttached();
    await amount("Net worth", "60,300 Indian rupees");
    await amount("Total income", "33,000 Indian rupees");
    await amount("Total expenses", "16,200 Indian rupees");
    await amount("Net savings", "16,800 Indian rupees");
    await expect(page.getByRole("region", { name: "Savings rate" }).getByText("50.9%")).toBeVisible();
  });

  test("every figure explains its calculation", async ({ page }) => {
    await page.goto("/preview");
    await page
      .getByRole("region", { name: "Net savings" })
      .getByRole("button", { name: /how .* is calculated/i })
      .click();
    const slip = page.getByRole("dialog");
    await expect(slip).toBeVisible();
    await expect(slip.getByText("Income", { exact: false }).first()).toBeVisible();
  });

  test("a new account sees an invitation, not zeros", async ({ page }) => {
    await page.goto("/preview?empty=1");
    await expect(page.getByRole("heading", { name: "Start with what you have today" })).toBeVisible();
    await expect(page.getByText("No transactions recorded yet").first()).toBeVisible();
  });

  test("the setup wizard walks through every step", async ({ page }) => {
    await page.goto("/preview/onboarding?step=1");
    await page.getByRole("link", { name: "Get started" }).click();
    await expect(page.getByRole("heading", { name: "About you" })).toBeVisible();
    await page.getByRole("button", { name: "Save and continue" }).click();
    await expect(page.getByRole("heading", { name: "Your accounts" })).toBeVisible();
    for (const heading of ["Your income", "Regular commitments", "A savings goal", "Your starting point"]) {
      await page.getByRole("link", { name: /Continue|Skip for now/ }).click();
      await expect(page.getByRole("heading", { name: heading })).toBeVisible();
    }
  });
});
