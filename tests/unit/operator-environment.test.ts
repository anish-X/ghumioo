import { describe, expect, test } from "vitest";
import { operatorEnvironment } from "@/server/auth/operator-environment";
import { localDemo, localDemoPreview, readFoundationConfig } from "@/server/database/environment-config";

const secret = "a".repeat(64);
const mailKey = "b".repeat(64);
const cronSecret = "c".repeat(48);

function configFor(overrides: Record<string, string | undefined>) {
  const env = {
    NODE_ENV: "development",
    DATABASE_URL: "postgresql://ghumioo_app:secret@127.0.0.1:55432/ghumioo_dev",
    BETTER_AUTH_URL: "http://localhost:3000",
    BETTER_AUTH_SECRET: secret,
    SMTP_URL: "smtp://127.0.0.1:1025",
    AUTH_FROM_EMAIL: "accounts@example.test",
    ...overrides,
  } as NodeJS.ProcessEnv;
  return { env, settings: readFoundationConfig(env) };
}

describe("operatorEnvironment isolation boundaries", () => {
  test("selects genuine webauthn mode for local development on localhost", () => {
    const { env, settings } = configFor({});
    expect(operatorEnvironment(settings, env)).toEqual({
      mode: "webauthn",
      origin: new URL("http://localhost:3000"),
      rpId: "localhost",
    });
  });

  test("selects genuine webauthn mode for isolated _test databases on localhost when fixture bypass is disabled", () => {
    const { env, settings } = configFor({
      NODE_ENV: "production",
      AUTH_LOCAL_TEST_MODE: "true",
      GHUMIOO_TEST_PLATFORM_FIXTURES: "false",
      DATABASE_URL: "postgresql://phase63_runtime:secret@127.0.0.1:56634/phase63_test",
      BETTER_AUTH_URL: "http://localhost:3127",
    });
    expect(operatorEnvironment(settings, env)).toEqual({
      mode: "webauthn",
      origin: new URL("http://localhost:3127"),
      rpId: "localhost",
    });
  });

  test("restricts fixture mode to isolated persistent demo and verified _test suites with explicit flag", () => {
    const demo = configFor({
      GHUMIOO_LOCAL_DEMO: "true",
      GHUMIOO_DEMO_PRODUCTION_PREVIEW: "false",
      DATABASE_URL: `postgresql://${localDemo.runtimeRole}:secret@${localDemo.databaseHost}${localDemo.databasePath}`,
      BETTER_AUTH_URL: localDemo.origin,
      SMTP_URL: localDemo.smtp,
      AUTH_MAIL_KEY: mailKey,
    });
    expect(operatorEnvironment(demo.settings, demo.env)).toEqual({
      mode: "fixture",
      origin: new URL(localDemo.origin),
      inProcessTest: false,
    });

    const preview = configFor({
      NODE_ENV: "production",
      GHUMIOO_LOCAL_DEMO: "true",
      GHUMIOO_DEMO_PRODUCTION_PREVIEW: "true",
      DATABASE_URL: `postgresql://${localDemo.runtimeRole}:secret@${localDemo.databaseHost}${localDemo.databasePath}`,
      BETTER_AUTH_URL: localDemoPreview.origin,
      SMTP_URL: localDemo.smtp,
      AUTH_MAIL_KEY: mailKey,
    });
    expect(operatorEnvironment(preview.settings, preview.env)).toEqual({
      mode: "fixture",
      origin: new URL(localDemoPreview.origin),
      inProcessTest: false,
    });

    const fixtureTest = configFor({
      NODE_ENV: "production",
      VITEST: "true",
      AUTH_LOCAL_TEST_MODE: "true",
      GHUMIOO_TEST_PLATFORM_FIXTURES: "true",
      DATABASE_URL: "postgresql://phase63_runtime:secret@127.0.0.1:56634/phase63_test",
      BETTER_AUTH_URL: "http://127.0.0.1:3101",
    });
    expect(operatorEnvironment(fixtureTest.settings, fixtureTest.env)).toEqual({
      mode: "fixture",
      origin: new URL("http://127.0.0.1:3101"),
      inProcessTest: true,
    });
  });

  test("authenticator-app verification requires a secure local operator environment and rejects mixed fixture mode", () => {
    const totp = configFor({ GHUMIOO_LOCAL_OPERATOR_TOTP: "true", OPERATOR_TOTP_KEYS: "e".repeat(64) });
    expect(operatorEnvironment(totp.settings, totp.env)).toMatchObject({ totp: true });
    const mixed = configFor({
      NODE_ENV: "production",
      AUTH_LOCAL_TEST_MODE: "true",
      DATABASE_URL: "postgresql://runtime:secret@127.0.0.1:56634/combined_test",
      GHUMIOO_LOCAL_OPERATOR_TOTP: "true",
      GHUMIOO_TEST_PLATFORM_FIXTURES: "true",
      OPERATOR_TOTP_KEYS: "e".repeat(64),
    });
    expect(operatorEnvironment(mixed.settings, mixed.env)).toBeUndefined();
  });

  test("denies operator access on 127.0.0.1 without explicit isolated fixture mode, and denies all hosted or Vercel configurations", () => {
    const ipWithoutFixture = configFor({
      NODE_ENV: "production",
      AUTH_LOCAL_TEST_MODE: "true",
      DATABASE_URL: "postgresql://phase63_runtime:secret@127.0.0.1:56634/phase63_test",
      BETTER_AUTH_URL: "http://127.0.0.1:3101",
    });
    expect(operatorEnvironment(ipWithoutFixture.settings, ipWithoutFixture.env)).toBeUndefined();

    const devWithFixtureFlag = configFor({
      GHUMIOO_TEST_PLATFORM_FIXTURES: "true",
      BETTER_AUTH_URL: "http://127.0.0.1:3000",
    });
    expect(operatorEnvironment(devWithFixtureFlag.settings, devWithFixtureFlag.env)).toBeUndefined();

    const authenticatedSmtp = configFor({
      SMTP_URL: "smtp://user:pass@127.0.0.1:1025",
    });
    expect(operatorEnvironment(authenticatedSmtp.settings, authenticatedSmtp.env)).toBeUndefined();

    const hosted = configFor({
      NODE_ENV: "production",
      VERCEL: "1",
      AUTH_LOCAL_TEST_MODE: "true",
      GHUMIOO_TEST_PLATFORM_FIXTURES: "true",
      DATABASE_URL: "postgresql://hosted_app:secret@db.example.com:5432/ghumioo_prod?sslmode=verify-full",
      BETTER_AUTH_URL: "https://preview.example.com",
      SMTP_URL: "smtps://mailer:secret@smtp.example.com:465",
      AUTH_FROM_EMAIL: "accounts@ghumioo.com",
      AUTH_MAIL_KEY: mailKey,
      CRON_SECRET: cronSecret,
      AUTH_TRUSTED_IP_HEADER: "x-vercel-forwarded-for",
    });
    expect(operatorEnvironment(hosted.settings, hosted.env)).toBeUndefined();

    const nonVercelHosted = configFor({
      NODE_ENV: "production",
      AUTH_LOCAL_TEST_MODE: "true",
      GHUMIOO_TEST_PLATFORM_FIXTURES: "true",
      DATABASE_URL: "postgresql://hosted_app:secret@db.example.com:5432/ghumioo_test?sslmode=verify-full",
      BETTER_AUTH_URL: "https://ops.ghumioo.com",
      SMTP_URL: "smtps://mailer:secret@smtp.example.com:465",
      AUTH_FROM_EMAIL: "accounts@ghumioo.com",
      AUTH_MAIL_KEY: mailKey,
      AUTH_TRUSTED_IP_HEADER: "x-forwarded-for",
    });
    expect(operatorEnvironment(nonVercelHosted.settings, nonVercelHosted.env)).toBeUndefined();
  });

  test("permits opt-in WebAuthn only on the canonical production Vercel origin", () => {
    const production = {
      NODE_ENV: "production",
      VERCEL: "1",
      VERCEL_TARGET_ENV: "production",
      GHUMIOO_HOSTED_OPERATOR_WEBAUTHN: "true",
      GHUMIOO_PRODUCTION_DATABASE_HOST: "ep-prod-pooler.ap-southeast-1.aws.neon.tech",
      DATABASE_URL: "postgresql://ghumioo_prod_app:placeholder@ep-prod-pooler.ap-southeast-1.aws.neon.tech/neondb?sslmode=verify-full",
      BETTER_AUTH_URL: "https://ghumioo.com",
      SMTP_URL: "smtps://mailer:secret@smtp.example.com:465",
      AUTH_FROM_EMAIL: "accounts@ghumioo.com",
      AUTH_MAIL_KEY: mailKey,
      CRON_SECRET: cronSecret,
    };
    const { env, settings } = configFor(production);
    expect(operatorEnvironment(settings, env)).toEqual({
      mode: "webauthn", origin: new URL(production.BETTER_AUTH_URL), rpId: "ghumioo.com",
    });
    const totp = { GHUMIOO_HOSTED_OPERATOR_TOTP: "true", OPERATOR_TOTP_KEYS: "d".repeat(64) };
    expect(operatorEnvironment(settings, { ...env, ...totp })).toMatchObject({ totp: true });
    expect(operatorEnvironment(settings, { ...env, ...totp, OPERATOR_TOTP_KEYS: "invalid" })).not.toHaveProperty("totp");
    expect(operatorEnvironment(settings, { ...env, ...totp, VERCEL_TARGET_ENV: "preview" })).toBeUndefined();
    expect(operatorEnvironment(settings, { ...env, ...totp, GHUMIOO_HOSTED_OPERATOR_WEBAUTHN: undefined })).toBeUndefined();
    for (const overrides of [
      { VERCEL_TARGET_ENV: "preview" },
      { BETTER_AUTH_URL: "https://ghumioo.vercel.app" },
      { BETTER_AUTH_URL: "https://www.ghumioo.com" },
      { BETTER_AUTH_URL: "https://ghumioo.com:8443" },
    ]) {
      expect(() => configFor({ ...production, ...overrides })).toThrow(/production target/);
    }
  });
});
