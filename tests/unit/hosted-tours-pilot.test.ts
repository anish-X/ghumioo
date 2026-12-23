import { afterEach, describe, expect, test, vi } from "vitest";
import { readFoundationConfig, localDemo } from "@/server/database/environment-config";
import { readHostedToursPilot } from "@/server/travel-requests/hosted-tours-pilot";
import { localSubmissionEnabled, replacementEnabled, submissionCapabilities } from "@/server/travel-requests/submission";
import { activeMatchingRuntime, geographicVerificationEnabled } from "@/server/geographic-matching/policy";
import { readHostedToursGeography } from "@/server/geographic-matching/hosted-tours-policy";
import { readHostedToursPackageScope } from "@/server/opportunities/hosted-tours-package-scope";
import { anonymousOfferPilotEnabled, testOpportunityAccessEnabled } from "@/server/opportunities/policy";
import { evaluateNotificationWorkerGate } from "@/features/notifications/policy";
import { automaticQuotationPublicationEnabled, hotelQuotationPublicationEnabled, hostedToursQuotationPublicationEnabled, packageQuotationEnabled } from "@/server/quotations/publication-policy";
import { hostedToursQuotationPilot, readHostedToursPackageOffer } from "@/server/quotations/hosted-tours-package";
import { syntheticHostedToursEnv, syntheticPilotProfile } from "../support/hosted-tours-pilot";

vi.mock("server-only", () => ({}));

const now = Date.parse("2030-01-01T00:00:00Z");
const profile = syntheticPilotProfile(["synthetic-traveller"], now);
const enabledEnv = {
  ...syntheticHostedToursEnv,
  GHUMIOO_HOSTED_TOURS_PILOT_ENABLED: "true",
  GHUMIOO_HOSTED_TOURS_PILOT_PROFILE: JSON.stringify(profile),
};
const hostedConfig = readFoundationConfig(syntheticHostedToursEnv);
const localEnv = {
  NODE_ENV: "production",
  DATABASE_URL: "postgresql://fixture@127.0.0.1/fixture_test",
  BETTER_AUTH_URL: "http://127.0.0.1:3000",
  BETTER_AUTH_SECRET: "a".repeat(40),
  AUTH_FROM_EMAIL: "accounts@example.test",
  SMTP_URL: "smtp://127.0.0.1:1026",
  AUTH_LOCAL_TEST_MODE: "true",
  OPPORTUNITY_ISOLATED_TEST_ENABLED: "true",
  GHUMIOO_REAL_WORLD_MATCHING_TEST: "automatic",
} satisfies NodeJS.ProcessEnv;

afterEach(() => {
  vi.unstubAllEnvs();
  vi.useRealTimers();
});

test("the hosted profile admits only listed account IDs and keeps all hosted downstream gates closed", () => {
  vi.useFakeTimers();
  vi.setSystemTime(now);
  for (const [key, value] of Object.entries(enabledEnv)) vi.stubEnv(key, value);
  expect(readHostedToursPilot(process.env, hostedConfig)).toMatchObject(profileWithoutStringDates());
  expect(submissionCapabilities("synthetic-traveller")).toEqual({ canSubmit: true, hostedPilot: true });
  expect(replacementEnabled("synthetic-traveller")).toBe(true);
  expect(submissionCapabilities("synthetic-outsider")).toEqual({ canSubmit: false, hostedPilot: false });
  expect(replacementEnabled("synthetic-outsider")).toBe(false);
  expect(localSubmissionEnabled()).toBe(false);
  expect(activeMatchingRuntime()).toBeUndefined();
  expect(geographicVerificationEnabled()).toBe(false);
  expect(testOpportunityAccessEnabled()).toBe(false);
  expect(anonymousOfferPilotEnabled()).toBe(false);
  expect(automaticQuotationPublicationEnabled()).toBe(false);
  expect(hotelQuotationPublicationEnabled()).toBe(false);
  expect(packageQuotationEnabled()).toBe(false);
  expect(evaluateNotificationWorkerGate(process.env, hostedConfig)).toEqual({allowed:false,reason:"tours_pilot_in_app_only"});
  expect(evaluateNotificationWorkerGate({ ...enabledEnv, GHUMIOO_NOTIFICATION_WORKER_LOCAL_SIMULATION:"true", GHUMIOO_NOTIFICATION_PROVIDER:"simulated" }, hostedConfig))
    .toEqual({allowed:false,reason:"tours_pilot_in_app_only"});
  expect(evaluateNotificationWorkerGate({...localEnv,GHUMIOO_NOTIFICATION_WORKER_LOCAL_SIMULATION:"true"},hostedConfig))
    .toEqual({allowed:false,reason:"isolated_local_config_required"});
});

function profileWithoutStringDates() {
  return { ...profile, validFrom: Date.parse(profile.validFrom), expiresAt: Date.parse(profile.expiresAt) };
}

test("package scope has an independent default-closed capability bound to the same pilot", () => {
  const operator = { GHUMIOO_HOSTED_OPERATOR_TOTP: "true", OPERATOR_TOTP_KEYS: "a".repeat(64) };
  expect(readHostedToursPackageScope({ ...enabledEnv, ...operator, GHUMIOO_HOSTED_TOURS_GEOGRAPHY_ENABLED: "true" }, hostedConfig, now)).toBeUndefined();
  const scope = { ...enabledEnv, ...operator, GHUMIOO_HOSTED_TOURS_PACKAGE_SCOPE_ENABLED: "true" };
  expect(readHostedToursPackageScope(scope, hostedConfig, now)).toEqual(readHostedToursPilot(enabledEnv, hostedConfig, now));
  expect(readHostedToursGeography(scope, hostedConfig, now)).toBeUndefined();
  expect(readHostedToursPackageScope(scope, readFoundationConfig(localEnv), now)).toBeUndefined();
  expect(readHostedToursPackageScope({ ...scope, GHUMIOO_HOSTED_OPERATOR_TOTP: "false" }, hostedConfig, now)).toBeUndefined();
  expect(readHostedToursPackageScope({ ...scope, VERCEL_TARGET_ENV: "preview" }, hostedConfig, now)).toBeUndefined();
  expect(readHostedToursPackageScope(scope, hostedConfig, Date.parse(profile.expiresAt))).toBeUndefined();
});

test("the fingerprint binds the complete approval and is invariant to equivalent input order", () => {
  const scoped = {
    ...profile,
    travellerIds: ["synthetic-traveller", "synthetic-traveller-2"],
    tripStarts: [{ key: "kathmandu", revision: 1 }, { key: "pokhara", revision: 2 }],
  };
  const read = (value: object) => readHostedToursPilot({
    ...enabledEnv, GHUMIOO_HOSTED_TOURS_PILOT_PROFILE: JSON.stringify(value),
  }, hostedConfig, now);
  const fingerprint = read(scoped)?.fingerprint;
  expect(fingerprint).toMatch(/^[0-9a-f]{64}$/);
  expect(read({ ...scoped, travellerIds: [...scoped.travellerIds].reverse(),
    tripStarts: [...scoped.tripStarts].reverse() })?.fingerprint).toBe(fingerprint);
  for (const change of [
    { id: "different-profile" }, { generation: 2 },
    { validFrom: new Date(now - 120_000).toISOString() },
    { expiresAt: new Date(now + 120_000).toISOString() },
    { travellerIds: ["synthetic-traveller"] },
    { tripStarts: [{ key: "kathmandu", revision: 2 }, scoped.tripStarts[1]] },
    { tripStarts: [{ key: "bandipur", revision: 1 }, scoped.tripStarts[1]] },
  ]) {
    expect(read({ ...scoped, ...change })?.fingerprint).toMatch(/^[0-9a-f]{64}$/);
    expect(read({ ...scoped, ...change })?.fingerprint).not.toBe(fingerprint);
  }
});

test("read-only Tours geography requires a separate capability and canonical TOTP environment without changing admission approval", () => {
  const env = { ...enabledEnv, GHUMIOO_HOSTED_TOURS_GEOGRAPHY_ENABLED: "true",
    GHUMIOO_HOSTED_OPERATOR_TOTP: "true", OPERATOR_TOTP_KEYS: "a".repeat(64) };
  expect(readHostedToursGeography(enabledEnv, hostedConfig, now)).toBeUndefined();
  expect(readHostedToursGeography(env, hostedConfig, now)?.fingerprint)
    .toBe(readHostedToursPilot(enabledEnv, hostedConfig, now)?.fingerprint);
  for (const change of [
    { GHUMIOO_HOSTED_OPERATOR_TOTP: "false" }, { OPERATOR_TOTP_KEYS: "bad" },
    { GHUMIOO_HOSTED_TOURS_GEOGRAPHY_ENABLED: "false" }, { GHUMIOO_HOSTED_TOURS_PILOT_ENABLED: "false" },
    { GHUMIOO_HOSTED_GEO_VERIFY: "true" }, { GHUMIOO_GEO_FIXTURES: "automatic" },
    { GHUMIOO_REAL_WORLD_MATCHING_TEST: "automatic" }, { VERCEL_TARGET_ENV: "preview" },
  ]) expect(readHostedToursGeography({ ...env, ...change }, hostedConfig, now)).toBeUndefined();
  expect(readHostedToursGeography(env, readFoundationConfig(localEnv), now)).toBeUndefined();
  expect(readHostedToursGeography(env, hostedConfig, Date.parse(profile.expiresAt))).toBeUndefined();
  for (const [key, value] of Object.entries(env)) vi.stubEnv(key, value);
  vi.useFakeTimers(); vi.setSystemTime(now);
  expect(geographicVerificationEnabled()).toBe(false);
  expect(activeMatchingRuntime()).toBeUndefined();
  expect(testOpportunityAccessEnabled()).toBe(false);
  expect(packageQuotationEnabled()).toBe(false);
  expect(evaluateNotificationWorkerGate(process.env, hostedConfig)).toEqual({ allowed: false, reason: "tours_pilot_in_app_only" });
});

describe("fail-closed hosted configuration", () => {
  test.each([
    ["missing enable flag", { GHUMIOO_HOSTED_TOURS_PILOT_ENABLED: undefined }],
    ["missing profile", { GHUMIOO_HOSTED_TOURS_PILOT_PROFILE: undefined }],
    ["invalid JSON", { GHUMIOO_HOSTED_TOURS_PILOT_PROFILE: "{" }],
    ["non-production", { VERCEL_TARGET_ENV: "preview" }],
    ["non-Vercel", { VERCEL: undefined }],
    ["test accounts", { AUTH_LOCAL_TEST_MODE: "true" }],
    ["demo", { GHUMIOO_LOCAL_DEMO: "true" }],
    ["test opportunity access", { OPPORTUNITY_ISOLATED_TEST_ENABLED: "true" }],
    ["fixture matching", { GHUMIOO_GEO_FIXTURES: "automatic" }],
    ["disposable real-world matching", { GHUMIOO_REAL_WORLD_MATCHING_TEST: "automatic" }],
    ["hosted geography mixing", { GHUMIOO_HOSTED_GEO_VERIFY: "true" }],
  ] as const)("%s", (_label, changes) => {
    expect(readHostedToursPilot({ ...enabledEnv, ...changes }, hostedConfig, now)).toBeUndefined();
  });

  test.each([
    ["unsupported version", { version: 2 }],
    ["missing generation", { generation: undefined }],
    ["invalid generation", { generation: 0 }],
    ["revoked", { state: "revoked" }],
    ["expired at exact end", { expiresAt: new Date(now).toISOString() }],
    ["not active yet", { validFrom: new Date(now + 1).toISOString() }],
    ["empty cohort", { travellerIds: [] }],
    ["invalid cohort", { travellerIds: ["contact@example.test"] }],
    ["empty geography", { tripStarts: [] }],
    ["unknown locality", { tripStarts: [{ key: "not-a-place", revision: 1 }] }],
    ["invalid revision", { tripStarts: [{ key: "kathmandu", revision: 0 }] }],
    ["ambiguous geography", { tripStarts: [{ key: "kathmandu", revision: 1 }, { key: "kathmandu", revision: 2 }] }],
    ["unexpected field", { categories: ["hotels-stays"] }],
  ] as const)("%s", (_label, changes) => {
    const env = { ...enabledEnv, GHUMIOO_HOSTED_TOURS_PILOT_PROFILE: JSON.stringify({ ...profile, ...changes }) };
    expect(readHostedToursPilot(env, hostedConfig, now)).toBeUndefined();
  });

  test("a production-shaped flag cannot authorize loopback or persistent demo configurations", () => {
    expect(readHostedToursPilot(enabledEnv, readFoundationConfig(localEnv), now)).toBeUndefined();
    expect(readHostedToursPilot(enabledEnv, readFoundationConfig({
      NODE_ENV: "development", GHUMIOO_LOCAL_DEMO: "true",
      DATABASE_URL: `postgresql://${localDemo.runtimeRole}:fixture@${localDemo.databaseHost}${localDemo.databasePath}`,
      BETTER_AUTH_URL: localDemo.origin, SMTP_URL: localDemo.smtp, AUTH_FROM_EMAIL: "accounts@example.test",
      BETTER_AUTH_SECRET: "a".repeat(40), AUTH_MAIL_KEY: "b".repeat(64),
    }), now)).toBeUndefined();
  });
});


test("the hosted package authoring and publication controls do not open fixture comparison or matching", () => {
  vi.useFakeTimers();
  vi.setSystemTime(now);
  for (const [key,value] of Object.entries(enabledEnv)) vi.stubEnv(key,value);
  vi.stubEnv("GHUMIOO_HOSTED_TOURS_OPPORTUNITY_ISSUANCE_ENABLED","true");
  expect(hostedToursQuotationPilot()).toBeUndefined();
  expect(hostedToursQuotationPublicationEnabled()).toBe(false);
  expect(readHostedToursPackageOffer(new Headers(),"request","offer","1")).toBeNull();
  vi.stubEnv("GHUMIOO_HOSTED_TOURS_QUOTATION_ENABLED","true");
  expect(hostedToursQuotationPilot()?.fingerprint).toBe(readHostedToursPilot(enabledEnv,hostedConfig,now)?.fingerprint);
  expect(readHostedToursPackageOffer(new Headers(),"request","offer","1")).toBeNull();
  vi.stubEnv("GHUMIOO_HOSTED_TOURS_QUOTATION_PUBLICATION_ENABLED","true");
  expect(packageQuotationEnabled()).toBe(false);
  expect(anonymousOfferPilotEnabled()).toBe(false);
  expect(activeMatchingRuntime()).toBeUndefined();
  vi.stubEnv("VERCEL_TARGET_ENV","preview");
  expect(hostedToursQuotationPilot()).toBeUndefined();
  expect(readHostedToursPackageOffer(new Headers(),"request","offer","1")).toBeNull();
});
