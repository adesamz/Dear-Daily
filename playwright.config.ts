import { defineConfig, devices } from "@playwright/test";
import { existsSync } from "node:fs";

// Local Supabase keys etc. (never commit .env.local).
if (existsSync(".env.local")) process.loadEnvFile(".env.local");

const BASE = process.env.E2E_BASE_URL ?? "http://localhost:3100";
const chromium = process.env.PW_CHROMIUM_PATH ?? (existsSync("/opt/pw-browsers/chromium") ? "/opt/pw-browsers/chromium" : undefined);

export default defineConfig({
  testDir: "tests/e2e",
  fullyParallel: false,
  workers: 1,
  retries: 0,
  timeout: 60_000,
  reporter: [["list"]],
  use: {
    baseURL: BASE,
    trace: "off",
    launchOptions: chromium ? { executablePath: chromium } : undefined,
  },
  projects: [
    { name: "desktop", use: { ...devices["Desktop Chrome"], viewport: { width: 1366, height: 900 } }, testIgnore: /mobile\.spec/ },
    { name: "mobile", use: { ...devices["Pixel 7"] }, testMatch: /mobile\.spec/ },
  ],
  // In CI the app is built first; locally reuse a running `next start -p 3100`.
  webServer: process.env.E2E_BASE_URL
    ? undefined
    : { command: "npm run start -- -p 3100", url: BASE, reuseExistingServer: true, timeout: 120_000 },
});
