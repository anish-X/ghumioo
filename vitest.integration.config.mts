import { fileURLToPath } from "node:url";
import { defineConfig } from "vitest/config";

export default defineConfig({
  resolve: {
    alias: {
      "@": fileURLToPath(new URL("./src", import.meta.url)),
      // The marker is enforced by Next when it builds. These tests run the server modules in Node.
      "server-only": fileURLToPath(new URL("./node_modules/server-only/empty.js", import.meta.url)),
    },
  },
  // Suites share one disposable job queue and canonical locality records.
  test: { include: ["tests/integration/**/*.test.ts"], testTimeout: 25_000, hookTimeout: 30_000, fileParallelism: false },
});
