import { describe, expect, test } from "vitest";
import { evaluateOtpSimulationGate } from "@/features/accounts/otp-policy";
import { maskPhoneE164 } from "@/features/accounts/phone";
import type { MatchingEnvironmentConfig } from "@/features/geographic-matching/policy";
import {
  buildNotificationIdempotencyKey,
  evaluateNotificationPreferencePrecedence,
  evaluatePrimarySmsRecipientEligibility,
  presentNotificationJobStatus,
  type PrimarySmsEligibilityInput,
} from "@/features/notifications/contract";
import {
  approvedRoutineSmsDeliveryWindowLabel,
  buildNotificationWorkerConfig,
  evaluateNotificationWorkerGate,
  evaluateQuietHours,
  provisionalNotificationDefaults,
} from "@/features/notifications/policy";

const baseEligible: PrimarySmsEligibilityInput = {
  organizationActive: true,
  organizationType: "supplier",
  membershipActive: true,
  membershipRole: "owner",
  userActive: true,
  emailVerified: true,
  phoneVerified: true,
  consentStatus: "authorized",
  consentPhoneGenerationMatches: true,
  consentAuthGenerationMatches: true,
  consentMembershipGenerationMatches: true,
  personalSmsPreferenceEnabled: true,
  organizationSmsEnabled: true,
};

describe("Phase 6.3B.3B.1B primary SMS recipient eligibility and explicit consent", () => {
  test("accepts an active supplier owner or admin with verified contacts, explicit consent, and enabled preferences", () => {
    expect(evaluatePrimarySmsRecipientEligibility(baseEligible)).toEqual({
      canBeDesignated: true,
      canReceiveDispatch: true,
      blockingReason: null,
    });
    expect(evaluatePrimarySmsRecipientEligibility({ ...baseEligible, membershipRole: "admin" })).toEqual({
      canBeDesignated: true,
      canReceiveDispatch: true,
      blockingReason: null,
    });
  });

  test("personal mobile verification alone never enables SMS without explicit recipient consent", () => {
    expect(
      evaluatePrimarySmsRecipientEligibility({
        ...baseEligible,
        phoneVerified: true,
        consentStatus: "not_authorized",
      }),
    ).toEqual({
      canBeDesignated: false,
      canReceiveDispatch: false,
      blockingReason: "recipient_sms_consent_missing",
    });

    expect(
      evaluatePrimarySmsRecipientEligibility({
        ...baseEligible,
        consentStatus: "withdrawn",
      }),
    ).toEqual({
      canBeDesignated: false,
      canReceiveDispatch: false,
      blockingReason: "recipient_sms_consent_missing",
    });

    expect(
      evaluatePrimarySmsRecipientEligibility({
        ...baseEligible,
        consentStatus: "revoked",
      }),
    ).toEqual({
      canBeDesignated: false,
      canReceiveDispatch: false,
      blockingReason: "recipient_sms_consent_missing",
    });
  });

  test("rejects unverified mobile, stale phone generation, revoked membership, ineligible roles, inactive users, suspended orgs, and personal opt-out", () => {
    expect(evaluatePrimarySmsRecipientEligibility({ ...baseEligible, phoneVerified: false }).blockingReason).toBe(
      "unverified_destination",
    );
    expect(
      evaluatePrimarySmsRecipientEligibility({ ...baseEligible, consentPhoneGenerationMatches: false }).blockingReason,
    ).toBe("recipient_phone_generation_stale");
    expect(
      evaluatePrimarySmsRecipientEligibility({ ...baseEligible, consentAuthGenerationMatches: false }).blockingReason,
    ).toBe("recipient_ineligible");
    expect(
      evaluatePrimarySmsRecipientEligibility({ ...baseEligible, consentMembershipGenerationMatches: false })
        .blockingReason,
    ).toBe("recipient_ineligible");
    expect(evaluatePrimarySmsRecipientEligibility({ ...baseEligible, membershipActive: false }).blockingReason).toBe(
      "recipient_membership_revoked",
    );
    expect(evaluatePrimarySmsRecipientEligibility({ ...baseEligible, membershipRole: "member" }).blockingReason).toBe(
      "recipient_unauthorized_role",
    );
    expect(evaluatePrimarySmsRecipientEligibility({ ...baseEligible, userActive: false }).blockingReason).toBe(
      "recipient_ineligible",
    );
    expect(evaluatePrimarySmsRecipientEligibility({ ...baseEligible, emailVerified: false }).blockingReason).toBe(
      "recipient_ineligible",
    );
    expect(evaluatePrimarySmsRecipientEligibility({ ...baseEligible, organizationActive: false }).blockingReason).toBe(
      "supplier_suspended",
    );
    expect(evaluatePrimarySmsRecipientEligibility({ ...baseEligible, organizationType: "agency" }).blockingReason).toBe(
      "supplier_suspended",
    );
    expect(
      evaluatePrimarySmsRecipientEligibility({ ...baseEligible, personalSmsPreferenceEnabled: false }),
    ).toEqual({
      canBeDesignated: false,
      canReceiveDispatch: false,
      blockingReason: "recipient_preference_disabled",
    });
  });

  test("allows designating an eligible consenting member while organization SMS is off, but blocks dispatch until enabled", () => {
    expect(
      evaluatePrimarySmsRecipientEligibility({
        ...baseEligible,
        organizationSmsEnabled: false,
      }),
    ).toEqual({
      canBeDesignated: true,
      canReceiveDispatch: false,
      blockingReason: "organization_sms_disabled",
    });
  });
});

describe("notification preference precedence and channel independence", () => {
  test("keeps in-app 24/7 and email independent of SMS settings", () => {
    expect(
      evaluateNotificationPreferencePrecedence({
        channel: "in_app",
        organizationSmsEnabled: false,
        isDesignatedPrimarySms: false,
        recipientConsentedSms: false,
        personalEmailEnabled: false,
        personalSmsEnabled: false,
      }),
    ).toEqual({ allowed: true, reason: null });

    expect(
      evaluateNotificationPreferencePrecedence({
        channel: "email",
        organizationSmsEnabled: false,
        isDesignatedPrimarySms: false,
        recipientConsentedSms: false,
        personalEmailEnabled: true,
        personalSmsEnabled: false,
      }),
    ).toEqual({ allowed: true, reason: null });

    expect(
      evaluateNotificationPreferencePrecedence({
        channel: "email",
        organizationSmsEnabled: true,
        isDesignatedPrimarySms: true,
        recipientConsentedSms: true,
        personalEmailEnabled: false,
        personalSmsEnabled: true,
      }),
    ).toEqual({ allowed: false, reason: "recipient_preference_disabled" });
  });

  test("prevents organization SMS enablement from overriding recipient opt-out or missing consent", () => {
    expect(
      evaluateNotificationPreferencePrecedence({
        channel: "sms",
        organizationSmsEnabled: true,
        isDesignatedPrimarySms: true,
        recipientConsentedSms: true,
        personalEmailEnabled: true,
        personalSmsEnabled: false,
      }),
    ).toEqual({ allowed: false, reason: "recipient_preference_disabled" });

    expect(
      evaluateNotificationPreferencePrecedence({
        channel: "sms",
        organizationSmsEnabled: true,
        isDesignatedPrimarySms: false,
        recipientConsentedSms: true,
        personalEmailEnabled: true,
        personalSmsEnabled: true,
      }),
    ).toEqual({ allowed: false, reason: "not_primary_sms_recipient" });

    expect(
      evaluateNotificationPreferencePrecedence({
        channel: "sms",
        organizationSmsEnabled: false,
        isDesignatedPrimarySms: true,
        recipientConsentedSms: true,
        personalEmailEnabled: true,
        personalSmsEnabled: true,
      }),
    ).toEqual({ allowed: false, reason: "organization_sms_disabled" });
  });
});

describe("quiet-hour boundaries (07:00 inclusive to 22:00 exclusive NPT) and OTP independence", () => {
  const defaultQuiet = buildNotificationWorkerConfig({}).quietHours;

  test("activates routine SMS quiet hours by default for 07:00–22:00 NPT", () => {
    expect(provisionalNotificationDefaults.quietHours.enabled).toBe(true);
    expect(defaultQuiet).toEqual({
      enabled: true,
      startHourNpt: 22,
      endHourNpt: 7,
      channels: ["sms"],
    });
    expect(approvedRoutineSmsDeliveryWindowLabel).toContain("07:00–22:00");
    expect(approvedRoutineSmsDeliveryWindowLabel).toContain("Asia/Kathmandu");
  });

  test("enforces exact 06:50, 07:00, 21:59, and 22:00 Nepal Time boundaries with midnight rollover", () => {
    // 06:50 NPT = 01:05 UTC -> defer until 07:00 NPT (01:15 UTC) same day
    const npt0650 = new Date("2026-12-11T01:05:00.000Z");
    const eval0650 = evaluateQuietHours(npt0650, defaultQuiet, "sms");
    expect(eval0650).toEqual({ deferred: true, resumeAt: new Date("2026-12-11T01:15:00.000Z") });

    // 07:00 NPT = 01:15 UTC -> exact opening boundary (eligible!)
    const npt0700 = new Date("2026-12-11T01:15:00.000Z");
    expect(evaluateQuietHours(npt0700, defaultQuiet, "sms")).toEqual({ deferred: false });

    // 21:59 NPT = 16:14 UTC -> eligible!
    const npt2159 = new Date("2026-12-11T16:14:00.000Z");
    expect(evaluateQuietHours(npt2159, defaultQuiet, "sms")).toEqual({ deferred: false });

    // 22:00 NPT = 16:15 UTC -> exact closing boundary -> defer until 07:00 NPT next day (2026-12-12T01:15:00Z)
    const npt2200 = new Date("2026-12-11T16:15:00.000Z");
    expect(evaluateQuietHours(npt2200, defaultQuiet, "sms")).toEqual({
      deferred: true,
      resumeAt: new Date("2026-12-12T01:15:00.000Z"),
    });

    // 00:30 NPT next day = 18:45 UTC on Dec 11 -> defer until 07:00 NPT Dec 12 (2026-12-12T01:15:00Z)
    const npt0030 = new Date("2026-12-11T18:45:00.000Z");
    expect(evaluateQuietHours(npt0030, defaultQuiet, "sms")).toEqual({
      deferred: true,
      resumeAt: new Date("2026-12-12T01:15:00.000Z"),
    });
  });

  test.each([
    ["2028-02-29", "2028-03-01"],
    ["2030-12-31", "2031-01-01"],
  ])("uses exact Nepal-time boundaries across %s to %s", (day, tomorrow) => {
    const local = (date: string, time: string) => new Date(`${date}T${time}+05:45`);
    for (const time of ["00:00:00", "06:50:00", "06:59:59"]) {
      expect(evaluateQuietHours(local(day, time), defaultQuiet, "sms"))
        .toEqual({ deferred: true, resumeAt: local(day, "07:00:00") });
    }
    for (const time of ["07:00:00", "21:59:00", "21:59:59"]) {
      expect(evaluateQuietHours(local(day, time), defaultQuiet, "sms")).toEqual({ deferred: false });
    }
    for (const time of ["22:00:00", "23:30:00"]) {
      expect(evaluateQuietHours(local(day, time), defaultQuiet, "sms"))
        .toEqual({ deferred: true, resumeAt: local(tomorrow, "07:00:00") });
    }
  });

  test("keeps email notifications and account OTP verification independent of marketplace quiet hours", () => {
    const npt2330 = new Date("2026-12-11T17:45:00.000Z");
    expect(evaluateQuietHours(npt2330, defaultQuiet, "email")).toEqual({ deferred: false });

    // Account OTP gate does not restrict by time of day or marketplace quiet-hours flags.
    const otpConfig: MatchingEnvironmentConfig = {
      local: true,
      demo: false,
      vercel: false,
      isolatedTest: true,
      database: { hostname: "127.0.0.1", pathname: "/ghumioo_test" },
      smtp: { hostname: "127.0.0.1", protocol: "smtp:", username: "", password: "" },
    };
    const otpGate = evaluateOtpSimulationGate(
      {
        AUTH_LOCAL_TEST_MODE: "true",
        GHUMIOO_OTP_LOCAL_SIMULATION: "true",
        GHUMIOO_OTP_PROVIDER: "simulated",
        BETTER_AUTH_SECRET: "a".repeat(32),
        AUTH_OTP_SECRET: "b".repeat(32),
        GHUMIOO_NOTIFICATION_QUIET_HOURS_ENABLED: "true",
      },
      otpConfig,
    );
    expect(otpGate).toEqual({ allowed: true, mode: "local_simulated" });
  });
});

describe("masked contact presentation, idempotency, simulation gate, and status presentation", () => {
  test("masks personal mobile numbers without revealing middle digits", () => {
    const masked = maskPhoneE164("+9779800001234");
    expect(masked).toContain("+977");
    expect(masked).toContain("34");
    expect(masked).not.toContain("9800001234");
    expect(masked).toContain("*");
  });

  test("produces distinct immutable logical notification keys when recipient changes", () => {
    const opp = "11111111-1111-4111-8111-111111111111";
    const k1 = buildNotificationIdempotencyKey({ opportunityId: opp, recipientId: "owner-1", channel: "sms" });
    const k2 = buildNotificationIdempotencyKey({ opportunityId: opp, recipientId: "admin-2", channel: "sms" });
    expect(k1).not.toBe(k2);
  });

  test("distinguishes simulated local acceptance from real delivery, unknown acceptance, suppression, and terminal failure", () => {
    const acceptedSim = presentNotificationJobStatus("PROVIDER_ACCEPTED", "local_simulated");
    expect(acceptedSim.label).toContain("Simulated");
    expect(acceptedSim.detail).toContain("Not a confirmed real delivery");
    expect(acceptedSim.isSimulatedAcceptance).toBe(true);

    const ambig = presentNotificationJobStatus("AMBIGUOUS", "local_simulated");
    expect(ambig.label).toContain("Unknown acceptance");
    expect(ambig.detail).toContain("Automatic resend is blocked");

    const suppressed = presentNotificationJobStatus("SUPPRESSED", "local_simulated");
    expect(suppressed.label).toContain("Suppressed");

    const failed = presentNotificationJobStatus("FAILED_TERMINAL", "local_simulated");
    expect(failed.label).toContain("Failed terminally");
  });

  test("fails closed on live delivery or non-simulated provider flags", () => {
    const validCfg: MatchingEnvironmentConfig = {
      local: true,
      demo: false,
      vercel: false,
      isolatedTest: true,
      database: { hostname: "127.0.0.1", pathname: "/ghumioo_test" },
      smtp: { hostname: "127.0.0.1", protocol: "smtp:", username: "", password: "" },
    };
    expect(
      evaluateNotificationWorkerGate(
        {
          AUTH_LOCAL_TEST_MODE: "true",
          GHUMIOO_NOTIFICATION_WORKER_LOCAL_SIMULATION: "true",
          GHUMIOO_LIVE_NOTIFICATION_DELIVERY: "true",
        },
        validCfg,
      ),
    ).toEqual({ allowed: false, reason: "live_delivery_disabled" });
  });
});
