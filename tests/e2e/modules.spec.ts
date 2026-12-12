import { expect, test } from "@playwright/test";

// Every module renders from the fictional sample workspace in the development
// preview (/preview/...), with no database. These check that each page loads,
// shows its heading and no error screen, and that writes are explained rather
// than attempted.

const MODULES = [
  "/preview",
  "/preview/transactions",
  "/preview/transactions/import",
  "/preview/income",
  "/preview/expenses",
  "/preview/budgets",
  "/preview/recurring",
  "/preview/accounts",
  "/preview/goals",
  "/preview/investments",
  "/preview/debts",
  "/preview/reports",
  "/preview/forecast",
  "/preview/ai-analyst",
  "/preview/settings",
];

for (const path of MODULES) {
  test(`${path} renders from the sample workspace`, async ({ page }) => {
    const errors: string[] = [];
    page.on("pageerror", (e) => errors.push(e.message));
    const response = await page.goto(path);
    expect(response?.status()).toBe(200);
    await expect(page.getByRole("heading", { level: 1 })).toBeVisible();
    await expect(page.getByText("Something went wrong")).toHaveCount(0);
    expect(errors).toEqual([]);
  });
}

test("the preview explains instead of saving a balance correction", async ({ page }) => {
  await page.goto("/preview/accounts/acc-primary");
  await page.getByRole("button", { name: "Match bank balance" }).click();
  await page.getByLabel("Balance your bank shows").fill("41000");
  await page.getByRole("button", { name: "Record adjustment" }).click();
  await expect(page.getByText(/This is the preview: nothing is saved/)).toBeVisible();
});

test("observations on the Overview are labelled as computed, not AI", async ({ page }) => {
  await page.goto("/preview");
  await expect(page.getByText("Computed from your records by fixed rules. Not AI.")).toBeVisible();
});

test("repeating payments found in the transactions can be added or dismissed", async ({ page }) => {
  await page.goto("/preview/recurring");
  await expect(page.getByRole("heading", { name: "Repeating payments we found" })).toBeVisible();
  await expect(page.getByText(/Found by fixed rules from your transactions\. Not AI\./)).toBeVisible();
  await page.getByRole("button", { name: "Add Netflix" }).click();
  await expect(page.getByText(/This is the preview: nothing is saved/)).toBeVisible();
  await page.getByRole("button", { name: "Dismiss Netflix" }).click();
  await expect(page.getByRole("button", { name: "Add Netflix" })).toHaveCount(0);
});

test("the spend screen fills in from a recent payee and explains instead of saving", async ({ page }) => {
  const errors: string[] = [];
  page.on("pageerror", (e) => errors.push(e.message));
  await page.goto("/preview/spend");
  await expect(page.getByRole("button", { name: "Save spend" })).toBeVisible();
  await page.getByLabel("Amount").fill("250");
  await page.getByLabel("Paid to").fill("Swiggy");
  await page.getByRole("button", { name: "Save spend" }).click();
  await expect(page.getByText(/This is the preview: nothing is saved/)).toBeVisible();
  expect(errors).toEqual([]);
});

test("the spend screen asks for an amount first", async ({ page }) => {
  await page.goto("/preview/spend");
  await page.getByRole("button", { name: "Save spend" }).click();
  await expect(page.locator("#amount-error")).toBeVisible();
});

test("Ask FinSight answers from the sample records by fixed rules, with a follow-up", async ({ page }) => {
  const errors: string[] = [];
  page.on("pageerror", (e) => errors.push(e.message));
  await page.goto("/preview/ai-analyst");
  await expect(page.getByRole("heading", { name: "Ask FinSight" })).toBeVisible();
  await page.getByLabel("Your question").fill("How much did I spend on food this month?");
  await page.getByRole("button", { name: "Ask", exact: true }).click();
  await expect(page.getByText(/You spent ₹[\d,]+ on Food in \w+ \d{4}/)).toBeVisible();
  await expect(page.getByText("Worked out from your records by fixed rules").first()).toBeVisible();
  await expect(page.getByText("How this was worked out").first()).toBeVisible();
  await page.getByLabel("Your question").fill("and last month?");
  await page.getByRole("button", { name: "Ask", exact: true }).click();
  // The follow-up keeps Food and moves to the month before.
  await expect(page.getByText(/on Food in \w+ \d{4}/)).toHaveCount(2);
  expect(errors).toEqual([]);
});

test("/ask is a short address for Ask FinSight", async ({ page }) => {
  await page.goto("/preview/ask");
  await expect(page).toHaveURL(/\/preview\/ai-analyst$/);
  await expect(page.getByRole("heading", { name: "Ask FinSight" })).toBeVisible();
});

// Decision tools ported from LifeOps: computed from the records by fixed rules, never AI.
for (const path of ["/preview/health", "/preview/afford", "/preview/review"]) {
  test(`${path} renders from the sample workspace`, async ({ page }) => {
    const errors: string[] = [];
    page.on("pageerror", (e) => errors.push(e.message));
    const response = await page.goto(path);
    expect(response?.status()).toBe(200);
    await expect(page.getByRole("heading", { level: 1 })).toBeVisible();
    await expect(page.getByText("Computed from your records by fixed rules.").first()).toBeVisible();
    await expect(page.getByText("Something went wrong")).toHaveCount(0);
    expect(errors).toEqual([]);
  });
}

test("the Overview leads with safe to spend and money health", async ({ page }) => {
  await page.goto("/preview");
  const hero = page.getByRole("region", { name: "Safe to spend" });
  await expect(hero.getByText(/Indian rupees/).first()).toBeAttached();
  await expect(hero.getByText(/^until salary on \d+ \w+$/)).toBeVisible();
  await hero.getByRole("button", { name: "How safe to spend is calculated" }).click();
  await expect(page.getByRole("dialog").getByText("Safety buffer").first()).toBeVisible();
  await page.keyboard.press("Escape");
  const health = page.getByRole("region", { name: "Money health" });
  await expect(health.getByRole("meter", { name: "Money health score" })).toBeVisible();
  await expect(health.getByText(/^(Strong|Steady|Stretched|At risk|Not enough history yet)$/).first()).toBeVisible();
  await expect(health.getByRole("link", { name: "See all factors" })).toHaveAttribute("href", "/preview/health");
});

test("the afford form returns a verdict with its figures", async ({ page }) => {
  await page.goto("/preview/afford");
  await page.getByLabel("How much").fill("25000");
  await page.getByRole("button", { name: "Check" }).click();
  await expect(page).toHaveURL(/amount=25000/);
  await expect(page.getByRole("heading", { name: /^(Yes, .+ fits|Wait until \d+ \w+|Not now)$/ })).toBeVisible();
  await expect(page.getByText("Room above your buffer")).toBeVisible();
  await page.getByLabel("How much").fill("lots");
  await page.getByRole("button", { name: "Check" }).click();
  await expect(page.getByText("Use digits only, like 25000 or 1,250.50")).toBeVisible();
});

test("the monthly review switches months from the picker", async ({ page }) => {
  await page.goto("/preview/review");
  await expect(page.getByRole("heading", { name: "Wins" })).toBeVisible();
  await expect(page.getByRole("heading", { name: "Watch" })).toBeVisible();
  await expect(page.getByRole("heading", { name: /^Next month: / })).toBeVisible();
  await page.getByRole("combobox", { name: "Month" }).click();
  await page.getByRole("option").nth(1).click();
  await expect(page).toHaveURL(/month=\d{4}-\d{2}/);
  await expect(page.getByRole("heading", { name: /^\w+ \d{4} in figures$/ })).toBeVisible();
});

test("search opens and jumps to a page", async ({ page }) => {
  const errors: string[] = [];
  page.on("pageerror", (e) => errors.push(e.message));
  await page.goto("/preview");
  await page.getByRole("button", { name: "Search FinSight" }).click();
  const input = page.getByPlaceholder("Search pages and actions…");
  await expect(input).toBeVisible();
  await input.fill("budgets");
  await page
    .getByRole("option", { name: /Budgets/ })
    .first()
    .click();
  await expect(page).toHaveURL(/\/preview\/budgets$/);
  expect(errors).toEqual([]);
});

const ALL_PREVIEW_PAGES = [
  "/preview",
  "/preview/transactions",
  "/preview/income",
  "/preview/expenses",
  "/preview/budgets",
  "/preview/recurring",
  "/preview/accounts",
  "/preview/goals",
  "/preview/investments",
  "/preview/debts",
  "/preview/reports",
  "/preview/forecast",
  "/preview/ask",
  "/preview/health",
  "/preview/afford",
  "/preview/review",
  "/preview/spend",
  "/preview/settings",
  "/preview/transactions/import",
  "/preview/onboarding",
];

test("no page scrolls sideways", async ({ page }) => {
  for (const path of ALL_PREVIEW_PAGES) {
    await page.goto(path);
    await page.waitForLoadState("networkidle");
    const { scroll, client } = await page.evaluate(() => ({
      scroll: document.documentElement.scrollWidth,
      client: document.documentElement.clientWidth,
    }));
    expect(scroll, `${path} is ${scroll}px wide on a ${client}px screen`).toBeLessThanOrEqual(client);
  }
});
