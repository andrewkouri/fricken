import { defineConfig } from "@playwright/test";
import { existsSync } from "node:fs";
import { resolve } from "node:path";
const local = resolve(".tools/browsers");
if (existsSync(local) && !process.env.PLAYWRIGHT_BROWSERS_PATH)
  process.env.PLAYWRIGHT_BROWSERS_PATH = local;
export default defineConfig({
  testDir: "tests",
  testMatch: "**/*.e2e.ts",
  outputDir: ".tools/test-results",
  workers: 1,
  timeout: 30000,
  expect: { timeout: 4000 },
  projects: [
    { name: "chrome", use: { browserName: "chromium", channel: "chrome" } },
    { name: "webkit", use: { browserName: "webkit" } },
  ],
  use: {
    headless: true,
    viewport: { width: 1340, height: 820 },
    screenshot: "only-on-failure",
  },
});
