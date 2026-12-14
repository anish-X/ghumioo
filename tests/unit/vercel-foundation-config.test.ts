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
