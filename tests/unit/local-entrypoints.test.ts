import { spawnSync } from "node:child_process";
import { closeSync, mkdtempSync, openSync, readFileSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join, resolve } from "node:path";
import { expect, test } from "vitest";

test.each([
  ["local-demo.mjs", "Use a development shell and a documented demo command."],
  ["local-mail.mjs", "The local mailbox is development-only."],
  ["dev-diagnose.mjs", "Accounts are disabled because DATABASE_URL is missing."],
])("loads shared account configuration from Node in %s", (script, message) => {
  const directory = mkdtempSync(join(tmpdir(), "ghumioo-local-entrypoint-"));
  const logPath = join(directory, "output.log");
  const log = openSync(logPath, "w", 0o600);
  try {
    const args = ["--conditions=react-server", resolve("scripts", script), "status"];
    const run = spawnSync(process.execPath, args, {
      cwd: directory,
      env: { ...process.env, NODE_ENV: "production", DATABASE_URL: "" },
      stdio: ["ignore", log, log],
    });
    expect(run.status).toBe(1);
    expect(readFileSync(logPath, "utf8")).toContain(message);
  } finally {
    closeSync(log);
    rmSync(directory, { recursive: true, force: true });
  }
});
