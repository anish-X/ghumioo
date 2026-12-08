import { afterEach, expect, test, vi } from "vitest";
import { localDemo } from "@/server/database/environment-config";
import { negotiationEnabled } from "@/server/negotiations/policy";

vi.mock("server-only", () => ({}));

afterEach(() => vi.unstubAllEnvs());

test("the retired negotiation gate stays closed under its former valid configuration", () => {
  const settings = {
    NODE_ENV: "development",
    GHUMIOO_LOCAL_DEMO: "true",
    AUTH_LOCAL_TEST_MODE: "false",
    DATABASE_URL: `postgresql://${localDemo.runtimeRole}:fixture@${localDemo.databaseHost}${localDemo.databasePath}`,
    BETTER_AUTH_URL: localDemo.origin,
    BETTER_AUTH_SECRET: "a".repeat(64),
    AUTH_MAIL_KEY: "b".repeat(64),
    AUTH_FROM_EMAIL: "accounts@example.test",
    SMTP_URL: localDemo.smtp,
    AUTH_TRUSTED_IP_HEADER: "",
    GHUMIOO_NEGOTIATION_ENABLED: "false",
  };
  for (const [name, value] of Object.entries(settings)) vi.stubEnv(name, value);
  expect(negotiationEnabled()).toBe(false);
  vi.stubEnv("GHUMIOO_NEGOTIATION_ENABLED", "true");
  expect(negotiationEnabled()).toBe(false);
  vi.stubEnv("NODE_ENV", "production");
  expect(negotiationEnabled()).toBe(false);
  vi.stubEnv("NODE_ENV", "development");
  vi.stubEnv("GHUMIOO_LOCAL_DEMO", "false");
  vi.stubEnv("AUTH_LOCAL_TEST_MODE", "true");
  vi.stubEnv("OPPORTUNITY_ISOLATED_TEST_ENABLED", "true");
  expect(negotiationEnabled()).toBe(false);
});
