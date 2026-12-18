import { expect, it } from "vitest";
import { readFoundationConfig } from "@/server/database/environment-config";

const hosted = {
  NODE_ENV: "production",
  VERCEL: "1",
  DATABASE_URL: "postgresql://runtime:placeholder@example.test/preview?sslmode=verify-full",
  BETTER_AUTH_URL: "https://preview.example.test",
  BETTER_AUTH_SECRET: "a".repeat(64),
  AUTH_MAIL_KEY: "b".repeat(64),
  CRON_SECRET: "c".repeat(64),
  SMTP_URL: "smtps://resend:placeholder@smtp.resend.com:465",
  AUTH_FROM_EMAIL: "accounts@mail.example.com",
} satisfies NodeJS.ProcessEnv;

it("keeps hosted registration closed until explicitly enabled and trusts Vercel ingress", () => {
  expect(readFoundationConfig(hosted)).toMatchObject({
    local: false, vercel: true, registrationEnabled: false, AUTH_TRUSTED_IP_HEADER: "x-vercel-forwarded-for",
  });
  expect(readFoundationConfig({ ...hosted, AUTH_REGISTRATION_ENABLED: "true" })?.registrationEnabled).toBe(true);
  expect(readFoundationConfig({ ...hosted, DATABASE_URL: undefined })).toBeNull();
});

it.each([
  [{ CRON_SECRET: undefined }, /CRON_SECRET/],
  [{ CRON_SECRET: hosted.AUTH_MAIL_KEY }, /CRON_SECRET/],
  [{ AUTH_TRUSTED_IP_HEADER: "x-client-ip" }, /AUTH_TRUSTED_IP_HEADER/],
  [{ BETTER_AUTH_URL: "http://localhost:3000" }, /BETTER_AUTH_URL/],
  [{ DATABASE_URL: "postgresql://runtime:placeholder@example.test/preview?sslmode=require" }, /sslmode=verify-full/],
  [{ DATABASE_URL: hosted.DATABASE_URL + "&sslmode=disable" }, /sslmode=verify-full/],
  [{ SMTP_URL: "smtp://resend:placeholder@smtp.resend.com:587" }, /implicit TLS/],
] as const)("rejects unsafe or incomplete hosted settings (%j)", (override, reason) => {
  expect(() => readFoundationConfig({ ...hosted, ...override })).toThrow(reason);
});

const staging = {
  ...hosted,
  VERCEL_TARGET_ENV: "staging",
  GHUMIOO_DEPLOYMENT_STAGE: "staging",
  GHUMIOO_STAGING_DATABASE_HOST: "ep-staging-pooler.ap-southeast-1.aws.neon.tech",
  DATABASE_URL: "postgresql://ghumioo_staging_app:placeholder@ep-staging-pooler.ap-southeast-1.aws.neon.tech/neondb?sslmode=verify-full",
  BETTER_AUTH_URL: "https://staging.ghumioo.com",
  SMTP_URL: undefined,
  CRON_SECRET: undefined,
  AUTH_FROM_EMAIL: "accounts@ghumioo.example.test",
} satisfies NodeJS.ProcessEnv;

it("supports protected staging authentication with registration and mail delivery closed", () => {
  expect(readFoundationConfig(staging)).toMatchObject({
    local: false, vercel: true, staging: true, registrationEnabled: false, smtp: undefined,
    database: { port: "5432" },
  });
});

it.each([
  [{ GHUMIOO_DEPLOYMENT_STAGE: undefined }, /staging environment/],
  [{ VERCEL_TARGET_ENV: "production" }, /staging environment/],
  [{ GHUMIOO_STAGING_DATABASE_HOST: undefined }, /verified Neon pooler/],
  [{ DATABASE_URL: hosted.DATABASE_URL }, /verified Neon pooler/],
  [{ DATABASE_URL: staging.DATABASE_URL.replace("-pooler", "") }, /verified Neon pooler/],
  [{ DATABASE_URL: staging.DATABASE_URL.replace("ep-staging", "ep-other") }, /verified Neon pooler/],
  [{ DATABASE_URL: staging.DATABASE_URL.replace("/neondb", "/ghumioo_staging") }, /verified Neon pooler/],
  [{ DATABASE_URL: staging.DATABASE_URL.replace("ghumioo_staging_app", "neondb_owner") }, /verified Neon pooler/],
  [{ DATABASE_URL: staging.DATABASE_URL.replace("neon.tech/", "neon.tech:6432/") }, /verified Neon pooler/],
  [{ DATABASE_URL: staging.DATABASE_URL + "&host=other.example.test" }, /verified Neon pooler/],
  [{ DATABASE_URL: staging.DATABASE_URL + "&user=neondb_owner" }, /verified Neon pooler/],
  [{ DATABASE_URL: staging.DATABASE_URL.replace("verify-full", "require") }, /verify-full/],
  [{ DATABASE_URL: staging.DATABASE_URL + "&sslmode=disable" }, /verify-full/],
  [{ BETTER_AUTH_URL: "https://ghumioo.vercel.app" }, /BETTER_AUTH_URL/],
  [{ SMTP_URL: hosted.SMTP_URL }, /SMTP_URL/],
  [{ CRON_SECRET: hosted.CRON_SECRET }, /CRON_SECRET/],
  [{ SPARROW_SMS_TOKEN: "placeholder" }, /SPARROW_SMS_TOKEN/],
  [{ RESEND_API_KEY: "placeholder" }, /RESEND_API_KEY/],
  [{ TEST_PROVISION_DATABASE_URL: "placeholder" }, /TEST_PROVISION_DATABASE_URL/],
  [{ MIGRATION_DATABASE_URL: "placeholder" }, /MIGRATION_DATABASE_URL/],
  [{ AUTH_REGISTRATION_ENABLED: "true" }, /AUTH_REGISTRATION_ENABLED/],
  [{ TRAVEL_REQUEST_SUBMISSION_ENABLED: "true" }, /TRAVEL_REQUEST_SUBMISSION_ENABLED/],
  [{ SUPPLIER_APPLICATION_SUBMISSION_ENABLED: "true" }, /SUPPLIER_APPLICATION_SUBMISSION_ENABLED/],
  [{ GHUMIOO_OTP_LOCAL_SIMULATION: "true" }, /GHUMIOO_OTP_LOCAL_SIMULATION/],
  [{ GHUMIOO_HOSTED_NOTIFICATIONS: "true" }, /GHUMIOO_HOSTED_NOTIFICATIONS/],
] as const)("rejects unsafe staging settings (%j)", (override, reason) => {
  expect(() => readFoundationConfig({ ...staging, ...override })).toThrow(reason);
});

const canary = {
  GHUMIOO_STAGING_AUTH_EMAIL_CANARY: "true",
  GHUMIOO_STAGING_AUTH_EMAIL_FROM: "accounts@mail.ghumioo.com",
  GHUMIOO_STAGING_AUTH_EMAIL_DOMAIN: "mail.ghumioo.com",
  GHUMIOO_STAGING_AUTH_EMAIL_REPLY_TO: "inbox@example.test",
  GHUMIOO_STAGING_AUTH_EMAIL_RECIPIENTS: "one@example.test,two@example.test",
  GHUMIOO_STAGING_AUTH_EMAIL_START_MS: "1800000000000",
  GHUMIOO_STAGING_AUTH_EMAIL_END_MS: "1800003600000",
  GHUMIOO_STAGING_AUTH_EMAIL_MAX_ATTEMPTS: "10",
  GHUMIOO_STAGING_RESEND_KEY: "re_fixture_only_stage_key",
  GHUMIOO_STAGING_EMAIL_DISPATCH_HASH: "e".repeat(64),
} as const;

it("allows only a recovery-only 60-minute staging Resend canary while registration and ordinary SMTP stay disabled", () => {
  const settings = readFoundationConfig({ ...staging, ...canary });
  expect(settings).toMatchObject({ staging: true, registrationEnabled: false, smtp: undefined,
    emailCanary: { smtp: { hostname: "smtp.resend.com", protocol: "smtps:", port: "465" },
      policy: { sender: canary.GHUMIOO_STAGING_AUTH_EMAIL_FROM, replyTo: canary.GHUMIOO_STAGING_AUTH_EMAIL_REPLY_TO,
        total: 10, lifetimeTotal: 50, allowVerify: false, emailChange: false, postChange: false } } });
  expect(readFoundationConfig({ ...staging, ...canary, GHUMIOO_STAGING_AUTH_EMAIL_MAX_ATTEMPTS: "1" })).toMatchObject({
    staging: true, registrationEnabled: false, emailCanary: { policy: { total: 1, lifetimeTotal: 50, allowVerify: false } },
  });
  for (const override of [{ GHUMIOO_STAGING_AUTH_EMAIL_MAX_ATTEMPTS: undefined },
    { GHUMIOO_STAGING_AUTH_EMAIL_MAX_ATTEMPTS: "" },
    { GHUMIOO_STAGING_AUTH_EMAIL_MAX_ATTEMPTS: "51" },
    { GHUMIOO_STAGING_AUTH_EMAIL_MAX_ATTEMPTS: "0" },
    { GHUMIOO_STAGING_AUTH_EMAIL_END_MS: "1800003600001" },
    { GHUMIOO_STAGING_AUTH_EMAIL_END_MS: "1800000000000" },
    { GHUMIOO_STAGING_AUTH_EMAIL_END_MS: "1799999999999" },
    { GHUMIOO_STAGING_AUTH_EMAIL_END_MS: "1800900000000" },
    { GHUMIOO_STAGING_AUTH_EMAIL_CHANGE_WARNING: "true" },
    { GHUMIOO_STAGING_AUTH_EMAIL_CHANGED_NOTICE: "true" },
    { AUTH_REGISTRATION_ENABLED: "true" },
    { GHUMIOO_STAGING_RESEND_KEY: undefined },
    { GHUMIOO_STAGING_AUTH_EMAIL_FROM: "accounts@example.test" }, { GHUMIOO_STAGING_EMAIL_DISPATCH_HASH: "weak" },
    { GHUMIOO_STAGING_AUTH_EMAIL_DOMAIN: "ghumioo.com" }, { GHUMIOO_STAGING_AUTH_EMAIL_REPLY_TO: undefined },
    { GHUMIOO_STAGING_AUTH_EMAIL_RECIPIENTS: "one@example.test,ONE@example.test" },
    { GHUMIOO_STAGING_REHEARSAL_DATABASE: "ghumioo_2c1_0123456789ab_test" },
    { SMTP_URL: hosted.SMTP_URL }, { GHUMIOO_LIVE_OTP_DELIVERY: "true" }]) {
    expect(() => readFoundationConfig({ ...staging, ...canary, ...override })).toThrow();
  }
  expect(() => readFoundationConfig({ ...hosted, ...canary })).toThrow(/protected staging email canary/);
});

const production = {
  ...hosted, VERCEL_TARGET_ENV: "production", BETTER_AUTH_URL: "https://ghumioo.com",
  GHUMIOO_PRODUCTION_DATABASE_HOST: "ep-prod-pooler.ap-southeast-1.aws.neon.tech",
  DATABASE_URL: "postgresql://ghumioo_prod_app:placeholder@ep-prod-pooler.ap-southeast-1.aws.neon.tech/neondb?sslmode=verify-full",
  SMTP_URL: undefined, CRON_SECRET: undefined, AUTH_FROM_EMAIL: "accounts@notify.ghumioo.com",
};

it("enables the production account foundation without SMTP or registration", () => {
  expect(readFoundationConfig({ ...production, AUTH_REGISTRATION_ENABLED: "true" })).toMatchObject({
    emailCanaryRequired: true, emailCanary: null, smtp: undefined, registrationEnabled: false,
    database: { port: "5432" },
  });
});

it.each([
  [{ VERCEL_TARGET_ENV: "preview" }, /production target/],
  [{ VERCEL: undefined }, /production target/],
  [{ NODE_ENV: "development" }, /production target/],
  [{ BETTER_AUTH_URL: "https://www.ghumioo.com" }, /production target/],
  [{ GHUMIOO_DEPLOYMENT_STAGE: "production" }, /staging environment/],
  [{ GHUMIOO_PRODUCTION_DATABASE_HOST: undefined }, /verified Neon pooler/],
  [{ DATABASE_URL: staging.DATABASE_URL }, /verified Neon pooler/],
  [{ DATABASE_URL: production.DATABASE_URL.replace("-pooler", "") }, /verified Neon pooler/],
  [{ DATABASE_URL: production.DATABASE_URL.replace("ghumioo_prod_app", "neondb_owner") }, /verified Neon pooler/],
  [{ DATABASE_URL: production.DATABASE_URL + "&host=other.example.test" }, /verified Neon pooler/],
  [{ DATABASE_URL: production.DATABASE_URL.replace("verify-full", "require") }, /sslmode=verify-full/],
] as const)("rejects unsafe production account configuration (%j)", (override, reason) => {
  expect(() => readFoundationConfig({ ...production, ...override })).toThrow(reason);
});

it("requires a finite, separately configured production canary and keeps public signup closed by default", () => {
  const sending = {
    ...production,
    SMTP_URL: "smtps://resend:re_fixture_only_prod_key@smtp.resend.com:465", AUTH_FROM_EMAIL: "accounts@ghumioo.com",
  };
  const canary = {
    GHUMIOO_PRODUCTION_AUTH_EMAIL_CANARY: "true",
    GHUMIOO_PRODUCTION_AUTH_EMAIL_FROM: sending.AUTH_FROM_EMAIL,
    GHUMIOO_PRODUCTION_AUTH_EMAIL_DOMAIN: "ghumioo.com",
    GHUMIOO_PRODUCTION_AUTH_EMAIL_REPLY_TO: "replies@example.test",
    GHUMIOO_PRODUCTION_AUTH_EMAIL_RECIPIENTS: "approved@example.test",
    GHUMIOO_PRODUCTION_AUTH_EMAIL_START_MS: "1800000000000",
    GHUMIOO_PRODUCTION_AUTH_EMAIL_END_MS: "1800003600000",
    GHUMIOO_PRODUCTION_AUTH_EMAIL_MAX_ATTEMPTS: "12",
    GHUMIOO_PRODUCTION_EMAIL_DISPATCH_HASH: "e".repeat(64),
  };
  expect(readFoundationConfig({ ...sending, AUTH_REGISTRATION_ENABLED: "true" })).toMatchObject({
    emailCanaryRequired: true, emailCanary: null, registrationEnabled: false,
  });
  expect(readFoundationConfig({ ...sending, ...canary })).toMatchObject({
    emailCanaryRequired: true, registrationEnabled: false,
    emailCanary: { policy: { origin: production.BETTER_AUTH_URL, prefix: "production-email-canary:v1:",
      invocationLimit: 24, total: 12, lifetimeTotal: 12, allowVerify: true } },
  });
  expect(readFoundationConfig({ ...sending, ...canary, AUTH_REGISTRATION_ENABLED: "true" })).toMatchObject({
    emailCanaryRequired: true, registrationEnabled: true,
    emailCanary: { policy: { allowVerify: true } },
  });
  for (const override of [
    { SMTP_URL: undefined },
    { GHUMIOO_PRODUCTION_AUTH_EMAIL_MAX_ATTEMPTS: "13" }, { GHUMIOO_PRODUCTION_AUTH_EMAIL_END_MS: "1800003600001" },
    { GHUMIOO_PRODUCTION_EMAIL_DISPATCH_HASH: undefined },
  ]) expect(() => readFoundationConfig({ ...sending, ...canary, ...override })).toThrow(/production email canary/);
});

const ongoing = {
  ...production,
  GHUMIOO_PRODUCTION_EMAIL_ENABLED: "true",
  GHUMIOO_PRODUCTION_EMAIL_PILOT_RECIPIENTS: "one@example.test,two@example.test",
  CRON_SECRET: hosted.CRON_SECRET,
  SMTP_URL: "smtps://resend:re_fixture_only_prod_key@smtp.resend.com:465",
};

it("requires a separate schedule secret and defaults production delivery to bounded quotas", () => {
  expect(readFoundationConfig(ongoing)).toMatchObject({
    emailCanaryRequired: false, emailCanary: null, registrationEnabled: false,
    productionMail: { recipients: new Set(["one@example.test", "two@example.test"]), dailyLimit: 80, monthlyLimit: 2000 },
  });
  expect(readFoundationConfig({
    ...ongoing, AUTH_REGISTRATION_ENABLED: "true", GHUMIOO_PRODUCTION_EMAIL_DAILY_LIMIT: "10",
  })).toMatchObject({ registrationEnabled: true, productionMail: { dailyLimit: 10 } });
  expect(() => readFoundationConfig({ ...ongoing, CRON_SECRET: ongoing.AUTH_MAIL_KEY })).toThrow(/CRON_SECRET/);
});

it.each([
  { GHUMIOO_PRODUCTION_EMAIL_MONTHLY_LIMIT: "2001" }, { GHUMIOO_PRODUCTION_EMAIL_DAILY_LIMIT: "0" },
  { SMTP_URL: "smtps://resend:re_fixture_only_prod_key@other.example.test:465" },
  { GHUMIOO_PRODUCTION_EMAIL_PILOT_RECIPIENTS: "one@example.test,ONE@example.test" },
  { AUTH_FROM_EMAIL: "other@example.test" },
])("rejects incomplete or unsafe ongoing production mail (%j)", (override) => {
  expect(() => readFoundationConfig({ ...ongoing, ...override })).toThrow(/production email/i);
});
