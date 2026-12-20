import { afterEach, beforeEach, expect, test, vi } from "vitest";
import { supplierSubmissionEnabled, supplierVoicePilotApplication } from "@/server/supplier-onboarding/config";

vi.mock("server-only", () => ({}));

const nominated = "c735bd4d-7bef-46b1-b5c7-e99a596ba52d";
const other = "d4c4e62a-7721-457a-b540-63fc2924db15";
const policy = "GHUMIOO_SUPPLIER_ADMISSION_POLICY";
const pilot = "GHUMIOO_SUPPLIER_VOICE_PILOT_APPLICATION_ID";
const submission = "SUPPLIER_APPLICATION_SUBMISSION_ENABLED";

function configure(env: Record<string, string | undefined>) {
  for (const [key, value] of Object.entries(env)) vi.stubEnv(key, value);
}

beforeEach(() => {
  configure({
    NODE_ENV: "production",
    VERCEL: "1",
    VERCEL_TARGET_ENV: "production",
    GHUMIOO_DEPLOYMENT_STAGE: undefined,
    GHUMIOO_LOCAL_DEMO: undefined,
    GHUMIOO_PRODUCTION_DATABASE_HOST: "ep-prod-pooler.ap-southeast-1.aws.neon.tech",
    DATABASE_URL: "postgresql://ghumioo_prod_app:placeholder@ep-prod-pooler.ap-southeast-1.aws.neon.tech/neondb?sslmode=verify-full",
    BETTER_AUTH_URL: "https://ghumioo.com",
    BETTER_AUTH_SECRET: "a".repeat(64),
    AUTH_MAIL_KEY: "b".repeat(64),
    AUTH_FROM_EMAIL: "accounts@notify.ghumioo.com",
    GHUMIOO_HOSTED_OPERATOR_TOTP: "true",
    OPERATOR_TOTP_KEYS: "bc".repeat(32),
    [policy]: undefined,
    [pilot]: undefined,
    [submission]: "true",
  });
});
afterEach(() => vi.unstubAllEnvs());

test.each([undefined, "", "closed", "pilot", "GENERAL_INTAKE"])("keeps production closed with policy %s and the legacy flag on", mode => {
  vi.stubEnv(policy, mode);
  expect(supplierSubmissionEnabled(nominated)).toBe(false);
  vi.stubEnv(pilot, nominated);
  expect(supplierVoicePilotApplication()).toBeNull();
  expect(supplierSubmissionEnabled(nominated)).toBe(false);
});

test.each([undefined, "", "invalid"])("fails closed with nominated-pilot and nomination %s", nomination => {
  configure({ [policy]: "nominated-pilot", [pilot]: nomination });
  expect(supplierSubmissionEnabled(nominated)).toBe(false);
});

test("requires the exact nomination, enabled submission and real hosted operator mode", () => {
  configure({ [policy]: "nominated-pilot", [pilot]: nominated.toUpperCase() });
  expect(supplierVoicePilotApplication()).toBe(nominated);
  expect(supplierSubmissionEnabled(nominated)).toBe(true);
  expect(supplierSubmissionEnabled(other)).toBe(false);
  expect(supplierSubmissionEnabled()).toBe(false);
  vi.stubEnv(submission, "false");
  expect(supplierSubmissionEnabled(nominated)).toBe(false);
  configure({ [submission]: "true", GHUMIOO_HOSTED_OPERATOR_TOTP: "false" });
  expect(supplierSubmissionEnabled(nominated)).toBe(false);
});

test("general intake requires its own explicit mode and an enabled switch", () => {
  configure({ [policy]: "general-intake", [submission]: "false" });
  expect(supplierSubmissionEnabled(nominated)).toBe(false);
  configure({ [submission]: "true", [pilot]: nominated });
  expect(supplierSubmissionEnabled(nominated)).toBe(false);
  vi.stubEnv(pilot, undefined);
  expect(supplierSubmissionEnabled(nominated)).toBe(true);
  expect(supplierSubmissionEnabled(other)).toBe(true);
});

test("preserves isolated loopback intake and rejects the local fallback against a remote database", () => {
  configure({
    NODE_ENV: "development", VERCEL: undefined, VERCEL_TARGET_ENV: undefined,
    GHUMIOO_LOCAL_OPERATOR_TOTP: "true",
    GHUMIOO_PRODUCTION_DATABASE_HOST: undefined,
    DATABASE_URL: "postgresql://ghumioo_app:placeholder@127.0.0.1:55432/ghumioo_dev",
    BETTER_AUTH_URL: "http://localhost:3000",
    SMTP_URL: "smtp://127.0.0.1:1025",
  });
  expect(supplierSubmissionEnabled(nominated)).toBe(true);
  vi.stubEnv(pilot, nominated);
  expect(supplierSubmissionEnabled(nominated)).toBe(true);
  expect(supplierSubmissionEnabled(other)).toBe(false);
  configure({ [pilot]: undefined, DATABASE_URL: "postgresql://runtime:placeholder@example.test/remote" });
  expect(supplierSubmissionEnabled(nominated)).toBe(false);
});
