import { defineConfig, devices } from "@playwright/test";

const PORT = Number(process.env.E2E_PORT ?? 3210);

/**
 * End-to-end smoke tests. They run without a Supabase project: they cover the
 * public pages, the not-configured gate, security headers and the development
 * preview. Signed-in journeys need a project and run against it separately
 * (docs/IMPLEMENTATION_STATUS.md).
 *
 * PLAYWRIGHT_CHROMIUM_PATH lets you point at an already-installed browser
 * instead of running `pnpm exec playwright install chromium`.
 */
const executablePath = process.env.PLAYWRIGHT_CHROMIUM_PATH || undefined;

export default defineConfig({
  testDir: "tests/e2e",
  fullyParallel: true,
  forbidOnly: !!process.env.CI,
  retries: process.env.CI ? 1 : 0,
  reporter: [["list"]],
  use: {
    baseURL: `http://localhost:${PORT}`,
    trace: "retain-on-failure",
    launchOptions: { executablePath },
  },
  projects: [
    { name: "desktop", use: { ...devices["Desktop Chrome"], launchOptions: { executablePath } } },
    { name: "mobile", use: { ...devices["Pixel 7"], launchOptions: { executablePath } } },
  ],
  webServer: {
    command: `pnpm exec next dev -p ${PORT}`,
    url: `http://localhost:${PORT}/setup`,
    reuseExistingServer: true,
    timeout: 120_000,
  },
});
