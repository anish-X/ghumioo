import { describe, expect, test, vi } from "vitest";
import { getCountries } from "libphonenumber-js/max";
vi.mock("server-only", () => ({}));
import {
  actionRequiresVerifiedContacts,
  buildOtpPolicyConfig,
  evaluateOtpSimulationGate,
  isContactEligibleForAction,
  provisionalOtpDefaults,
} from "@/features/accounts/otp-policy";
import {
  DEFAULT_PHONE_COUNTRY,
  getCountryCallingOptions,
  isSimulatedOtpFixtureDestination,
  maskPhoneE164,
  parseMobileNumber,
} from "@/features/accounts/phone";
import {
  computeDestinationDigest,
  computeOtpDigest,
  generateNumericOtp,
  sealSimulatedOtpPayload,
  unsealSimulatedOtpPayload,
  verifyOtpDigest,
} from "@/server/auth/otp-crypto";

const validSecret = "a".repeat(64);
const validConfig = {
  database: new URL("postgresql://ghumioo_test_app:pass@127.0.0.1:55432/ghumioo_test"),
  origin: new URL("http://127.0.0.1:3101"),
  smtp: new URL("smtp://127.0.0.1:1025"),
  local: true,
  demo: false,
  vercel: false,
  isolatedTest: true,
};

const validSimEnv = {
  AUTH_LOCAL_TEST_MODE: "true",
  GHUMIOO_OTP_LOCAL_SIMULATION: "true",
  GHUMIOO_OTP_PROVIDER: "simulated",
  BETTER_AUTH_SECRET: "b".repeat(64),
  AUTH_OTP_SECRET: validSecret,
};

describe("mobile phone normalization and validation", () => {
  test("defaults to Nepal (+977) and normalizes equivalent Nepal mobile representations to identical E.164", () => {
    expect(DEFAULT_PHONE_COUNTRY).toBe("NP");
    const countries = getCountryCallingOptions();
    expect(countries[0]?.code).toBe("NP");
    expect(countries[0]?.callingCode).toBe("+977");
    expect(countries.map(({ code }) => code).sort()).toEqual(getCountries().sort());

    const variants = [
      ["9800000042", undefined],
      ["980-000-0042", "NP"],
      ["980 000 0042", "np"],
      ["09800000042", "NP"],
      ["+977 980-000-0042", "NP"],
      ["+9779800000042", undefined],
      ["00977 9800000042", "NP"],
    ] as const;

    for (const [raw, country] of variants) {
      const parsed = parseMobileNumber(raw, country);
      expect(parsed.ok, `Expected ${raw} (${country}) to parse`).toBe(true);
      if (parsed.ok) {
        expect(parsed.value.e164).toBe("+9779800000042");
        expect(parsed.value.country).toBe("NP");
        expect(parsed.value.callingCode).toBe("+977");
        expect(parsed.value.type).toBe("MOBILE");
      }
    }
  });

  test("supports international mobile numbers including shared fixed/mobile regions like US/CA", () => {
    const india = parseMobileNumber("98765 43210", "IN");
    expect(india.ok).toBe(true);
    if (india.ok) expect(india.value.e164).toBe("+919876543210");

    const australia = parseMobileNumber("+61 491 570 006");
    expect(australia.ok).toBe(true);
    if (australia.ok) {
      expect(australia.value.e164).toBe("+61491570006");
      expect(australia.value.country).toBe("AU");
      expect(australia.value.type).toBe("MOBILE");
    }

    const us = parseMobileNumber("(202) 555-0100", "US");
    expect(us.ok).toBe(true);
    if (us.ok) {
      expect(us.value.e164).toBe("+12025550100");
      expect(us.value.type).toBe("FIXED_LINE_OR_MOBILE");
    }
  });

  test("rejects missing, malformed, non-mobile landline, and mismatched country-code numbers", () => {
    expect(parseMobileNumber("", "NP")).toMatchObject({ ok: false, code: "PHONE_REQUIRED" });
    expect(parseMobileNumber("   ", "NP")).toMatchObject({ ok: false, code: "PHONE_REQUIRED" });
    expect(parseMobileNumber(null, "NP")).toMatchObject({ ok: false, code: "PHONE_REQUIRED" });
    expect(parseMobileNumber("abc1234567", "NP")).toMatchObject({ ok: false, code: "PHONE_FORMAT_INVALID" });
    expect(parseMobileNumber("9800000042\u0000", "NP")).toMatchObject({ ok: false, code: "PHONE_FORMAT_INVALID" });
    expect(parseMobileNumber("12345", "NP")).toMatchObject({ ok: false, code: "PHONE_FORMAT_INVALID" });
    expect(parseMobileNumber("9800000042", "ZZ")).toMatchObject({ ok: false, code: "PHONE_COUNTRY_INVALID" });
    // Kathmandu landline (+977 1-4221234) must be rejected as non-mobile
    expect(parseMobileNumber("014221234", "NP")).toMatchObject({ ok: false, code: "PHONE_NOT_MOBILE" });
    expect(parseMobileNumber("+97714221234")).toMatchObject({ ok: false, code: "PHONE_NOT_MOBILE" });
    // Mismatched explicit country selector vs explicit + calling code
    expect(parseMobileNumber("+61491570006", "NP")).toMatchObject({ ok: false, code: "PHONE_COUNTRY_MISMATCH" });
  });

  test("masks canonical E.164 phone numbers without exposing full digits", () => {
    expect(maskPhoneE164("+9779800000042")).toBe("+977 98******42");
    expect(maskPhoneE164("+12025550100")).toBe("+1 20******00");
    expect(maskPhoneE164("+61491570006")).toBe("+61 49*****06");
  });

  test("restricts Stage 1 simulated OTP delivery to explicit fixture allowlist", () => {
    expect(isSimulatedOtpFixtureDestination("+9779800000001")).toBe(true);
    expect(isSimulatedOtpFixtureDestination("+9779800009999")).toBe(true);
    expect(isSimulatedOtpFixtureDestination("+12025550142")).toBe(true);
    expect(isSimulatedOtpFixtureDestination("+61491570006")).toBe(true);
    expect(isSimulatedOtpFixtureDestination("+9779841234567")).toBe(false);
    expect(isSimulatedOtpFixtureDestination("+919876543210")).toBe(false);
    expect(isSimulatedOtpFixtureDestination("+919876543210", "+919876543210")).toBe(true);
  });
});

describe("OTP generation, HMAC digest binding, and encrypted test sink", () => {
  test("generates 6-digit numeric OTPs preserving leading zeros and verifies constant-time HMAC bindings", () => {
    for (let i = 0; i < 30; i += 1) {
      const code = generateNumericOtp(6);
      expect(code).toMatch(/^\d{6}$/);
    }

    const base = {
      challengeId: "11111111-1111-4111-8111-111111111111",
      userId: "user-123",
      purpose: "verify_account_phone" as const,
      phoneE164: "+9779800000042",
      authGeneration: 2,
      phoneGeneration: 0,
      otp: "004219", // Leading zeros preserved
    };

    const digest = computeOtpDigest(base, validSecret);
    expect(digest.length).toBe(32);
    expect(verifyOtpDigest(base, digest, validSecret)).toBe(true);

    // Every bound dimension must reject tampering
    expect(verifyOtpDigest({ ...base, otp: "004218" }, digest, validSecret)).toBe(false);
    expect(verifyOtpDigest({ ...base, challengeId: "22222222-2222-4222-8222-222222222222" }, digest, validSecret)).toBe(false);
    expect(verifyOtpDigest({ ...base, userId: "user-456" }, digest, validSecret)).toBe(false);
    expect(verifyOtpDigest({ ...base, purpose: "verify_phone_change" }, digest, validSecret)).toBe(false);
    expect(verifyOtpDigest({ ...base, phoneE164: "+9779800000043" }, digest, validSecret)).toBe(false);
    expect(verifyOtpDigest({ ...base, authGeneration: 3 }, digest, validSecret)).toBe(false);
    expect(verifyOtpDigest({ ...base, phoneGeneration: 1 }, digest, validSecret)).toBe(false);
    expect(verifyOtpDigest(base, digest, "c".repeat(64))).toBe(false);

    expect(computeDestinationDigest("+9779800000042", validSecret).length).toBe(32);
  });

  test("seals and unseals simulated OTP payloads with challenge-bound AAD", () => {
    const challengeId = "33333333-3333-4333-8333-333333333333";
    const sealed = sealSimulatedOtpPayload(
      challengeId,
      { otp: "010203", phoneE164: "+9779800000042", purpose: "verify_account_phone", issuedAt: "2026-12-11T00:00:00.000Z" },
      validSecret,
    );
    expect(sealed).not.toContain("010203");
    expect(sealed).not.toContain("9800000042");

    const unsealed = unsealSimulatedOtpPayload(challengeId, sealed, validSecret);
    expect(unsealed.otp).toBe("010203");
    expect(unsealed.phoneE164).toBe("+9779800000042");

    // Wrong challenge AAD or wrong secret must fail authentication
    expect(() => unsealSimulatedOtpPayload("44444444-4444-4444-8444-444444444444", sealed, validSecret)).toThrow();
    expect(() => unsealSimulatedOtpPayload(challengeId, sealed, "d".repeat(64))).toThrow();
  });
});

describe("OTP policy defaults, fail-closed simulation gate, and marketplace eligibility policy", () => {
  test("applies approved provisional local defaults and enforces bounded overrides", () => {
    const defaults = buildOtpPolicyConfig({});
    expect(defaults.otpLength).toBe(6);
    expect(defaults.ttlSeconds).toBe(300);
    expect(defaults.resendCooldownSeconds).toBe(60);
    expect(defaults.maxAttemptsPerChallenge).toBe(5);
    expect(defaults.accountSendLimitPerHour).toBe(5);
    expect(defaults.accountSendLimitPerDay).toBe(10);
    expect(defaults.destinationSendLimitPerHour).toBe(5);
    expect(defaults.destinationSendLimitPerDay).toBe(10);

    // Out-of-bounds values fall back to safe defaults
    const outOfBounds = buildOtpPolicyConfig({
      GHUMIOO_OTP_TTL_SECONDS: "999999",
      GHUMIOO_OTP_MAX_ATTEMPTS: "0",
      GHUMIOO_OTP_RESEND_COOLDOWN_SECONDS: "-5",
    });
    expect(outOfBounds.ttlSeconds).toBe(provisionalOtpDefaults.ttlSeconds);
    expect(outOfBounds.maxAttemptsPerChallenge).toBe(provisionalOtpDefaults.maxAttemptsPerChallenge);
    expect(outOfBounds.resendCooldownSeconds).toBe(provisionalOtpDefaults.resendCooldownSeconds);
  });

  test("fails closed on Vercel, hosted, live flags, .local-demo, live provider credentials, and weak/missing secrets", () => {
    expect(evaluateOtpSimulationGate(validSimEnv, validConfig)).toEqual({ allowed: true, mode: "local_simulated" });

    expect(evaluateOtpSimulationGate({ ...validSimEnv, VERCEL: "1" }, validConfig)).toMatchObject({ allowed: false, reason: "vercel_disabled" });
    expect(evaluateOtpSimulationGate({ ...validSimEnv, GHUMIOO_LIVE_OTP_DELIVERY: "true" }, validConfig)).toMatchObject({ allowed: false, reason: "live_otp_disabled" });
    expect(evaluateOtpSimulationGate({ ...validSimEnv, GHUMIOO_LOCAL_DEMO: "true" }, validConfig)).toMatchObject({ allowed: false, reason: "persistent_demo_isolated" });
    expect(evaluateOtpSimulationGate({ ...validSimEnv, SPARROW_SMS_TOKEN: "live-token" }, validConfig)).toMatchObject({ allowed: false, reason: "unexpected_live_provider_config" });
    expect(evaluateOtpSimulationGate({ ...validSimEnv, RESEND_API_KEY: "re_live_123" }, validConfig)).toMatchObject({ allowed: false, reason: "unexpected_live_provider_config" });
    expect(evaluateOtpSimulationGate({ ...validSimEnv, GHUMIOO_OTP_PROVIDER: "sparrow" }, validConfig)).toMatchObject({ allowed: false, reason: "non_simulated_provider_blocked" });
    expect(evaluateOtpSimulationGate({ ...validSimEnv, GHUMIOO_OTP_LOCAL_SIMULATION: "false" }, validConfig)).toMatchObject({ allowed: false, reason: "otp_simulation_not_enabled" });
    expect(evaluateOtpSimulationGate({ ...validSimEnv, AUTH_OTP_SECRET: "" }, validConfig)).toMatchObject({ allowed: false, reason: "missing_or_weak_otp_secret" });
    expect(evaluateOtpSimulationGate({ ...validSimEnv, AUTH_OTP_SECRET: validSimEnv.BETTER_AUTH_SECRET }, validConfig)).toMatchObject({ allowed: false, reason: "missing_or_weak_otp_secret" });
    expect(
      evaluateOtpSimulationGate(validSimEnv, {
        ...validConfig,
        database: new URL("postgresql://ghumioo_app:pass@127.0.0.1:55432/ghumioo_dev"),
      }),
    ).toMatchObject({ allowed: false, reason: "loopback_test_database_required" });
  });

  test("distinguishes nonbinding/safety actions from verified-contact-gated marketplace mutations", () => {
    const unverified = { emailVerified: true, phoneVerified: false };
    const verified = { emailVerified: true, phoneVerified: true };

    for (const allowedAction of [
      "browse_catalogue",
      "save_travel_draft",
      "save_supplier_draft",
      "save_quotation_draft",
      "cancel_or_withdraw",
      "account_recovery",
      "revoke_access",
    ] as const) {
      expect(actionRequiresVerifiedContacts(allowedAction)).toBe(false);
      expect(isContactEligibleForAction(allowedAction, unverified)).toBe(true);
    }

    for (const protectedAction of [
      "submit_travel_request",
      "grant_opportunity_consent",
      "submit_supplier_application",
      "submit_independent_quotation",
      "submit_package_quotation",
      "accept_independent_quotation",
      "accept_package_quotation",
      "confirm_availability",
      "issue_organization_invitation",
      "change_membership_role",
      "submit_operating_location",
      "initiate_checkout_order",
    ] as const) {
      expect(actionRequiresVerifiedContacts(protectedAction)).toBe(true);
      expect(isContactEligibleForAction(protectedAction, unverified)).toBe(false);
      expect(isContactEligibleForAction(protectedAction, verified)).toBe(true);
    }
  });
});
