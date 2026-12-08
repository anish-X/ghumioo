import { describe, expect, it } from "vitest";
import { localDemo, localDemoPreview, readFoundationConfig } from "@/server/database/environment-config";

const isolated = {
  NODE_ENV: "development",
  GHUMIOO_LOCAL_DEMO: "true",
  DATABASE_URL: `postgresql://${localDemo.runtimeRole}:disposable@${localDemo.databaseHost}${localDemo.databasePath}`,
  BETTER_AUTH_URL: localDemo.origin,
  BETTER_AUTH_SECRET: "a".repeat(64),
  AUTH_MAIL_KEY: "b".repeat(64),
  SMTP_URL: localDemo.smtp,
  AUTH_FROM_EMAIL: "accounts@example.test",
} satisfies NodeJS.ProcessEnv;
const preview = {
  ...isolated,
  NODE_ENV: "production",
  GHUMIOO_DEMO_PRODUCTION_PREVIEW: "true",
  BETTER_AUTH_URL: localDemoPreview.origin,
} satisfies NodeJS.ProcessEnv;

describe("local demo foundation boundary", () => {
  it("requires an explicit flag and a valid isolated development configuration", () => {
    expect(readFoundationConfig(isolated)?.demo).toBe(true);
    expect(readFoundationConfig({ ...isolated, GHUMIOO_LOCAL_DEMO: "false" })?.demo).toBe(false);
    expect(readFoundationConfig({ NODE_ENV: "development" })).toBeNull();
  });

  it("allows a separately configured production preview for the exact synthetic services", () => {
    expect(readFoundationConfig(preview)).toMatchObject({ demo: true, preview: true, local: true });
    expect(localDemoPreview.cookiePrefix).not.toBe(localDemo.cookiePrefix);
  });

  it.each([
    { GHUMIOO_LOCAL_DEMO: "false" },
    { NODE_ENV: "development" },
    { BETTER_AUTH_URL: localDemo.origin },
    { DATABASE_URL: "postgresql://tester:secret@127.0.0.1:55432/ghumioo_test" },
    { SMTP_URL: "smtp://127.0.0.1:1025" },
    { AUTH_LOCAL_TEST_MODE: "true" },
  ] as const)("rejects a preview outside its isolated configuration", (override) => {
    expect(() => readFoundationConfig({ ...preview, ...override })).toThrow(/Local demo/);
  });

  it.each([
    ["a production process", { NODE_ENV: "production", AUTH_LOCAL_TEST_MODE: "true" }],
    ["a normal development database", { DATABASE_URL: "postgresql://dev:secret@127.0.0.1:55432/ghumioo_dev" }],
    ["the fixture database", { DATABASE_URL: "postgresql://tester:secret@127.0.0.1:55432/ghumioo_test" }],
    ["a database URL with connection overrides", { DATABASE_URL: isolated.DATABASE_URL + "?host=example.com" }],
    ["an external origin", { BETTER_AUTH_URL: "https://demo.example.com" }],
    ["a different localhost port", { BETTER_AUTH_URL: "http://127.0.0.1:3000" }],
    ["a non-demo inbox", { SMTP_URL: "smtp://127.0.0.1:1025" }],
    ["a remote SMTP endpoint", { SMTP_URL: "smtps://user:password@smtp.example.com" }],
    ["the test-mode flag", { AUTH_LOCAL_TEST_MODE: "true" }],
    ["an externally supplied identity header", { AUTH_TRUSTED_IP_HEADER: "x-client-ip" }],
    ["a missing mail key", { AUTH_MAIL_KEY: undefined }],
  ] as const)("rejects %s", (_caseName, options) => {
    expect(() => readFoundationConfig({ ...isolated, ...options })).toThrow(/Local demo/);
  });
});
