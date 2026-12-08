import { defineConfig, devices } from "@playwright/test";

export default defineConfig({
  testDir: "./tests/demo-browser",
  outputDir: "test-results/owner-demo",
  workers: 1,
  timeout: 240_000,
  expect: { timeout: 20_000 },
  projects: [{ name: "chromium", use: { ...devices["Desktop Chrome"] } }],
  use: {
    baseURL: "http://127.0.0.1:3105",
    actionTimeout: 15_000,
    navigationTimeout: 25_000,
    reducedMotion: "reduce",
    trace: "off",
    screenshot: "off",
    video: "off",
  },
});
