import { defineConfig, devices } from "@playwright/test";

export default defineConfig({
  testDir: "./tests/foundation-browser",
  outputDir: "test-results/marketplace-foundation",
  projects: [{ name: "chromium", use: { ...devices["Desktop Chrome"] } }],
  timeout: 60_000,
  // Auth flows carry one-time credentials. Capture selected rendered states explicitly.
  use: { reducedMotion: "reduce", actionTimeout: 15_000, navigationTimeout: 25_000, trace: "off", screenshot: "off", video: "off" },
});
