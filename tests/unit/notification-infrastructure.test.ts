import { describe, expect, test, vi } from "vitest";

vi.mock("server-only", () => ({}));
import {
  realWorldPackageMatchingPolicy,
  realWorldServiceMatchingPolicy,
  type MatchingEnvironmentConfig,
} from "@/features/geographic-matching/policy";
import {
  buildLogicalNotificationKey,
  buildNotificationIdempotencyKey,
  isTerminalNotificationState,
  isValidNotificationTransition,
  templateKeyForMatchPolicy,
} from "@/features/notifications/contract";
import {
  buildNotificationWorkerConfig,
  classifyFailureCode,
  computeRetryDecision,
  evaluateNotificationWorkerGate,
  evaluateQuietHours,
  isSyntheticTestEmail,
  isSyntheticTestPhoneE164,
} from "@/features/notifications/policy";
import {
  assertPrivacySafeNotificationContent,
  buildAuthenticatedOpportunityUrl,
  renderSupplierNotificationContent,
} from "@/features/notifications/templates";
import {
  SimulatedResendEmailAdapter,
  type SimulatedResendLedger,
} from "@/server/notifications/adapters/simulated-resend";

const validLocalConfig: MatchingEnvironmentConfig = {
  local: true,
  demo: false,
  vercel: false,
  isolatedTest: true,
  database: { hostname: "127.0.0.1", pathname: "/ghumioo_test" },
  smtp: { hostname: "127.0.0.1", protocol: "smtp:", username: "", password: "" },
};

const validEnv = {
  GHUMIOO_NOTIFICATION_WORKER_LOCAL_SIMULATION: "true",
  AUTH_LOCAL_TEST_MODE: "true",
};

describe("notification identity and deduplication keys", () => {
  test("produces deterministic channel-specific logical and idempotency keys", () => {
    const opp = "11111111-1111-4111-8111-111111111111";
    const rec = "user-recipient-1";
    const emailLogical = buildLogicalNotificationKey({ opportunityId: opp, recipientId: rec, channel: "email" });
    const smsLogical = buildLogicalNotificationKey({ opportunityId: opp, recipientId: rec, channel: "sms" });

    expect(emailLogical).not.toBe(smsLogical);

    const emailKey1 = buildNotificationIdempotencyKey({ opportunityId: opp, recipientId: rec, channel: "email" });
    const emailKey2 = buildNotificationIdempotencyKey({ opportunityId: opp, recipientId: rec, channel: "email" });
    const smsKey = buildNotificationIdempotencyKey({ opportunityId: opp, recipientId: rec, channel: "sms" });

    expect(emailKey1).toBe(emailKey2);
    expect(emailKey1).toMatch(/^ghm-notif-v1:[0-9a-f]{40}$/);
    expect(smsKey).toMatch(/^ghm-notif-v1:[0-9a-f]{40}$/);
    expect(emailKey1).not.toBe(smsKey);
  });

  test("maps real-world service and package matching policies to distinct templates", () => {
    expect(templateKeyForMatchPolicy(realWorldServiceMatchingPolicy)).toBe("supplier-opportunity-v1");
    expect(templateKeyForMatchPolicy(realWorldPackageMatchingPolicy)).toBe("supplier-package-opportunity-v1");
  });
});

describe("notification lifecycle state machine", () => {
  test("enforces allowed transitions and rejects terminal state resurrection", () => {
    expect(isValidNotificationTransition("PENDING", "CLAIMED")).toBe(true);
    expect(isValidNotificationTransition("CLAIMED", "DISPATCHING")).toBe(true);
    expect(isValidNotificationTransition("CLAIMED", "PENDING")).toBe(true);
    expect(isValidNotificationTransition("CLAIMED", "SUPPRESSED")).toBe(true);
    expect(isValidNotificationTransition("DISPATCHING", "PROVIDER_ACCEPTED")).toBe(true);
    expect(isValidNotificationTransition("DISPATCHING", "RETRY_SCHEDULED")).toBe(true);
    expect(isValidNotificationTransition("DISPATCHING", "AMBIGUOUS")).toBe(true);
    expect(isValidNotificationTransition("AMBIGUOUS", "PROVIDER_ACCEPTED")).toBe(true);
    expect(isValidNotificationTransition("AMBIGUOUS", "PENDING")).toBe(true);

    // Disallowed shortcuts and terminal resurrections
    expect(isValidNotificationTransition("PENDING", "PROVIDER_ACCEPTED")).toBe(false);
    expect(isValidNotificationTransition("PENDING", "DISPATCHING")).toBe(false);
    expect(isValidNotificationTransition("PROVIDER_ACCEPTED", "PENDING")).toBe(false);
    expect(isValidNotificationTransition("SUPPRESSED", "PENDING")).toBe(false);
    expect(isValidNotificationTransition("FAILED_TERMINAL", "RETRY_SCHEDULED")).toBe(false);

    expect(isTerminalNotificationState("PROVIDER_ACCEPTED")).toBe(true);
    expect(isTerminalNotificationState("SUPPRESSED")).toBe(true);
    expect(isTerminalNotificationState("FAILED_TERMINAL")).toBe(true);
    expect(isTerminalNotificationState("AMBIGUOUS")).toBe(false);
  });
});

describe("retry, backoff, failure classification and quiet hours", () => {
  test("computes bounded exponential backoff with deterministic jitter and respects Retry-After", () => {
    const now = new Date("2026-12-11T06:00:00.000Z");
    const expires = new Date("2026-12-12T06:00:00.000Z");

    const attempt1 = computeRetryDecision({
      attemptCount: 1,
      maxAttempts: 5,
      initialDelaySeconds: 30,
      maxDelaySeconds: 1800,
      now,
      opportunityExpiresAt: expires,
      random: () => 0.5, // jitterFactor = 1.0
    });
    expect(attempt1).toEqual({
      kind: "retry",
      delaySeconds: 30,
      nextAttemptAt: new Date(now.getTime() + 30_000),
    });

    const attempt3LowJitter = computeRetryDecision({
      attemptCount: 3,
      maxAttempts: 5,
      initialDelaySeconds: 30,
      maxDelaySeconds: 1800,
      now,
      opportunityExpiresAt: expires,
      random: () => 0, // 30 * 4 * 0.75 = 90
    });
    expect(attempt3LowJitter).toEqual({
      kind: "retry",
      delaySeconds: 90,
      nextAttemptAt: new Date(now.getTime() + 90_000),
    });

    const throttled = computeRetryDecision({
      attemptCount: 1,
      maxAttempts: 5,
      initialDelaySeconds: 30,
      maxDelaySeconds: 1800,
      retryAfterSeconds: 120,
      now,
      opportunityExpiresAt: expires,
      random: () => 0.5,
    });
    expect(throttled).toEqual({
      kind: "retry",
      delaySeconds: 120,
      nextAttemptAt: new Date(now.getTime() + 120_000),
    });
  });

  test("stops retrying at maxAttempts or past opportunity expiration", () => {
    const now = new Date("2026-12-11T06:00:00.000Z");
    const farExpiry = new Date("2026-12-12T06:00:00.000Z");
    const nearExpiry = new Date("2026-12-11T06:00:20.000Z");

    expect(
      computeRetryDecision({
        attemptCount: 5,
        maxAttempts: 5,
        initialDelaySeconds: 30,
        maxDelaySeconds: 1800,
        now,
        opportunityExpiresAt: farExpiry,
        random: () => 0.5,
      }),
    ).toEqual({ kind: "terminal", failureCode: "max_attempts_exceeded" });

    expect(
      computeRetryDecision({
        attemptCount: 1,
        maxAttempts: 5,
        initialDelaySeconds: 30,
        maxDelaySeconds: 1800,
        now,
        opportunityExpiresAt: nearExpiry,
        random: () => 0.5,
      }),
    ).toEqual({ kind: "terminal", failureCode: "opportunity_expired_during_retry" });
  });

  test("classifies retryable, ambiguous, and permanent failures accurately", () => {
    expect(classifyFailureCode("retryable_rejection")).toMatchObject({
      targetState: "RETRY_SCHEDULED",
      retryable: true,
      ambiguous: false,
    });
    expect(classifyFailureCode("provider_throttled")).toMatchObject({
      targetState: "RETRY_SCHEDULED",
      retryable: true,
    });
    expect(classifyFailureCode("timeout_unknown_acceptance")).toMatchObject({
      targetState: "AMBIGUOUS",
      retryable: false,
      ambiguous: true,
    });
    expect(classifyFailureCode("worker_crashed_during_dispatch")).toMatchObject({
      targetState: "AMBIGUOUS",
      ambiguous: true,
    });
    expect(classifyFailureCode("invalid_destination")).toMatchObject({
      targetState: "FAILED_TERMINAL",
      retryable: false,
      ambiguous: false,
    });
  });

  test("evaluates Nepal Time (UTC+05:45) quiet hours without affecting non-quiet channels", () => {
    const policy = {
      enabled: true,
      startHourNpt: 22,
      endHourNpt: 7,
      channels: ["sms"] as const,
    };
    // 17:30 UTC = 23:15 NPT (inside 22:00 - 07:00 quiet window)
    const lateNightUtc = new Date("2026-12-11T17:30:00.000Z");
    const smsEval = evaluateQuietHours(lateNightUtc, policy, "sms");
    expect(smsEval.deferred).toBe(true);
    if (smsEval.deferred) {
      // 07:00 NPT next day = 01:15 UTC on Dec 12
      expect(smsEval.resumeAt.toISOString()).toBe("2026-12-12T01:15:00.000Z");
    }
    // Email not in quiet channels -> not deferred
    expect(evaluateQuietHours(lateNightUtc, policy, "email")).toEqual({ deferred: false });

    // 06:00 UTC = 11:45 NPT (daytime)
    expect(evaluateQuietHours(new Date("2026-12-11T06:00:00.000Z"), policy, "sms")).toEqual({ deferred: false });
  });
});

describe("privacy-preserving templates and synthetic destination guards", () => {
  test("renders minimal email and SMS templates containing only authenticated portal link", () => {
    const orgId = "22222222-2222-4222-8222-222222222222";
    const oppId = "33333333-3333-4333-8333-333333333333";
    const origin = new URL("http://127.0.0.1:3000");

    const email = renderSupplierNotificationContent({
      channel: "email",
      templateKey: "supplier-opportunity-v1",
      appOrigin: origin,
      organizationId: orgId,
      opportunityId: oppId,
    });
    expect(email.channel).toBe("email");
    if (email.channel === "email") {
      expect(email.text).toContain("Ghumioo");
      expect(email.text).toContain(`/supplier/${orgId}/requests/customer/${oppId}`);
      expect(email.html).toContain(`/supplier/${orgId}/requests/customer/${oppId}`);
    }
    expect(() =>
      assertPrivacySafeNotificationContent(email, ["Sita Sharma", "customer@example.com", "+9779841000000"]),
    ).not.toThrow();

    const sms = renderSupplierNotificationContent({
      channel: "sms",
      templateKey: "supplier-package-opportunity-v1",
      appOrigin: origin,
      organizationId: orgId,
      opportunityId: oppId,
    });
    expect(sms.channel).toBe("sms");
    expect(sms.text).toContain("travel package bidding opportunity");
    expect(() => assertPrivacySafeNotificationContent(sms)).not.toThrow();
  });

  test("rejects non-HTTPS non-loopback origins and invalid UUIDs in portal links", () => {
    expect(() =>
      buildAuthenticatedOpportunityUrl(
        new URL("http://ghumioo.example.com"),
        "22222222-2222-4222-8222-222222222222",
        "33333333-3333-4333-8333-333333333333",
      ),
    ).toThrow();
    expect(() =>
      buildAuthenticatedOpportunityUrl(new URL("http://127.0.0.1:3000"), "not-a-uuid", "33333333-3333-4333-8333-333333333333"),
    ).toThrow();
  });

  test("restricts Stage 1 destinations strictly to synthetic test domains and reserved test phone blocks", () => {
    expect(isSyntheticTestEmail("supplier@ghumioo.test")).toBe(true);
    expect(isSyntheticTestEmail("owner@hotel.example")).toBe(true);
    expect(isSyntheticTestEmail("real.owner@gmail.com")).toBe(false);
    expect(isSyntheticTestEmail("real.owner@hotel.com.np")).toBe(false);

    expect(isSyntheticTestPhoneE164("+9779800001234")).toBe(true);
    expect(isSyntheticTestPhoneE164("+15550101234")).toBe(true);
    expect(isSyntheticTestPhoneE164("+9779841234567")).toBe(false);
    expect(isSyntheticTestPhoneE164("9800001234")).toBe(false);
  });
});

describe("fail-closed Stage 1 environment isolation gate", () => {
  test("allows only explicit isolated local simulation configuration", () => {
    expect(evaluateNotificationWorkerGate(validEnv, validLocalConfig)).toEqual({
      allowed: true,
      mode: "local_simulated",
    });
  });

  test.each([
    { GHUMIOO_HOSTED_TOURS_PILOT_ENABLED: "true" },
    { GHUMIOO_HOSTED_TOURS_PILOT_ENABLED: "false", GHUMIOO_HOSTED_TOURS_PILOT_PROFILE: '{"state":"revoked"}' },
    { GHUMIOO_HOSTED_TOURS_PILOT_PROFILE: "malformed retained profile" },
    { GHUMIOO_HOSTED_TOURS_PILOT_ENABLED: "invalid" },
  ])("L5.7 closes both request-derived channels under a configured Tours pilot (%j)", marker => {
    const stale = { ...validEnv, GHUMIOO_NOTIFICATION_EMAIL_ENABLED: "true", GHUMIOO_NOTIFICATION_SMS_ENABLED: "true", ...marker };
    expect(evaluateNotificationWorkerGate(stale, validLocalConfig)).toEqual({ allowed:false,reason:"tours_pilot_in_app_only" });
    expect(evaluateNotificationWorkerGate(stale, null)).toEqual({ allowed:false,reason:"tours_pilot_in_app_only" });
    expect(evaluateNotificationWorkerGate({ ...stale, VERCEL:"1", GHUMIOO_HOSTED_NOTIFICATIONS:"true", GHUMIOO_LIVE_NOTIFICATION_DELIVERY:"true" }, validLocalConfig))
      .toEqual({ allowed:false,reason:"tours_pilot_in_app_only" });
  });

  test("fails closed on Vercel, hosted flags, live delivery flags, persistent demo, or non-simulated providers", () => {
    expect(evaluateNotificationWorkerGate({ ...validEnv, VERCEL: "1" }, validLocalConfig)).toEqual({
      allowed: false,
      reason: "vercel_disabled",
    });
    expect(
      evaluateNotificationWorkerGate({ ...validEnv, GHUMIOO_HOSTED_NOTIFICATIONS: "true" }, validLocalConfig),
    ).toEqual({
      allowed: false,
      reason: "hosted_notifications_disabled",
    });
    expect(
      evaluateNotificationWorkerGate({ ...validEnv, GHUMIOO_LIVE_NOTIFICATION_DELIVERY: "true" }, validLocalConfig),
    ).toEqual({
      allowed: false,
      reason: "live_delivery_disabled",
    });
    expect(evaluateNotificationWorkerGate({ ...validEnv, GHUMIOO_LOCAL_DEMO: "true" }, validLocalConfig)).toEqual({
      allowed: false,
      reason: "persistent_demo_isolated",
    });
    expect(
      evaluateNotificationWorkerGate({ ...validEnv, GHUMIOO_NOTIFICATION_PROVIDER: "resend" }, validLocalConfig),
    ).toEqual({
      allowed: false,
      reason: "non_simulated_provider_blocked",
    });
    expect(
      evaluateNotificationWorkerGate({ ...validEnv, GHUMIOO_NOTIFICATION_PROVIDER: "sparrow" }, validLocalConfig),
    ).toEqual({
      allowed: false,
      reason: "non_simulated_provider_blocked",
    });
    expect(
      evaluateNotificationWorkerGate(
        validEnv,
        { ...validLocalConfig, database: { hostname: "127.0.0.1", pathname: "/ghumioo_dev" } },
      ),
    ).toEqual({
      allowed: false,
      reason: "loopback_test_database_required",
    });
    expect(evaluateNotificationWorkerGate({}, validLocalConfig)).toEqual({
      allowed: false,
      reason: "worker_flag_not_enabled",
    });
  });

  test("ignores live provider credentials in env and bounds worker config defaults safely", () => {
    const cfg = buildNotificationWorkerConfig({
      ...validEnv,
      RESEND_API_KEY: "re_should_be_ignored",
      SPARROW_SMS_TOKEN: "sparrow_should_be_ignored",
      GHUMIOO_NOTIFICATION_BATCH_SIZE: "9999", // out of range -> fallback 25
      GHUMIOO_NOTIFICATION_CONCURRENCY: "0", // out of range -> fallback 5
    });
    expect(cfg.batchSize).toBe(25);
    expect(cfg.concurrency).toBe(5);
    expect(cfg.maxAttempts).toBe(5);
    expect(cfg.initialRetryDelaySeconds).toBe(30);
    expect(cfg.maxRetryDelaySeconds).toBe(1800);
    expect(cfg.quietHours.enabled).toBe(true);
    expect(cfg.quietHours.startHourNpt).toBe(22);
    expect(cfg.quietHours.endHourNpt).toBe(7);
    expect(cfg.quietHours.channels).toEqual(["sms"]);
  });
});

describe("simulated Resend reconciliation durability contract", () => {
  const sampleContent = renderSupplierNotificationContent({
    channel: "email",
    templateKey: "supplier-opportunity-v1",
    appOrigin: new URL("http://127.0.0.1:3000"),
    organizationId: "22222222-2222-4222-8222-222222222222",
    opportunityId: "33333333-3333-4333-8333-333333333333",
  });

  test("never treats missing process-local in-memory state as authoritative proof of nonacceptance", async () => {
    const idempotencyKey = buildNotificationIdempotencyKey({
      opportunityId: "33333333-3333-4333-8333-333333333333",
      recipientId: "user-ephemeral-1",
      channel: "email",
    });

    const adapterA = new SimulatedResendEmailAdapter({ persistence: "memory" });
    const res = await adapterA.dispatch({
      notificationId: "44444444-4444-4444-8444-444444444444",
      idempotencyKey,
      channel: "email",
      destination: "supplier@ghumioo.test",
      content: sampleContent,
      correlationId: "55555555-5555-4555-8555-555555555555",
      timeoutMs: 2000,
    });
    expect(res.kind).toBe("accepted");
    // Same in-memory adapter knows it accepted.
    expect((await adapterA.reconcile(idempotencyKey)).kind).toBe("accepted");

    // Recreated in-memory adapter simulates loss of process-local state -> MUST return unknown, NOT not_found.
    const recreated = new SimulatedResendEmailAdapter({ persistence: "memory" });
    expect(await recreated.reconcile(idempotencyKey)).toEqual({
      kind: "unknown",
      providerName: "simulated-resend",
      simulated: true,
    });
  });

  test("authoritative shared ledger distinguishes accepted, not_found, and unavailable states across recreated adapters", async () => {
    const sharedStore = new Map<
      string,
      {
        providerRef: string;
        dispatchCount: number;
        notificationId: string;
        correlationId: string;
        acceptedAt: Date;
        contentPreviewLength: number;
      }
    >();
    let available = true;
    const sharedLedger: SimulatedResendLedger = {
      authoritative: true,
      async recordAcceptance(request, providerRef, acceptedAt) {
        const existing = sharedStore.get(request.idempotencyKey);
        if (existing) {
          existing.dispatchCount += 1;
          return {
            record: { ...existing, idempotencyKey: request.idempotencyKey, destinationKind: "synthetic_email" },
            replay: true,
          };
        }
        const entry = {
          providerRef,
          dispatchCount: 1,
          notificationId: request.notificationId,
          correlationId: request.correlationId,
          acceptedAt,
          contentPreviewLength: request.content.text.length,
        };
        sharedStore.set(request.idempotencyKey, entry);
        return {
          record: { ...entry, idempotencyKey: request.idempotencyKey, destinationKind: "synthetic_email" },
          replay: false,
        };
      },
      async lookup(idempotencyKey) {
        if (!available) return { status: "unavailable" };
        const existing = sharedStore.get(idempotencyKey);
        if (existing) {
          return {
            status: "accepted",
            record: { ...existing, idempotencyKey, destinationKind: "synthetic_email" },
          };
        }
        return { status: "not_found", authoritative: true };
      },
    };

    const acceptedKey = buildNotificationIdempotencyKey({
      opportunityId: "33333333-3333-4333-8333-333333333333",
      recipientId: "user-shared-1",
      channel: "email",
    });
    const missingKey = buildNotificationIdempotencyKey({
      opportunityId: "33333333-3333-4333-8333-333333333333",
      recipientId: "user-shared-2",
      channel: "email",
    });

    const adapter1 = new SimulatedResendEmailAdapter({ ledger: sharedLedger });
    await adapter1.dispatch({
      notificationId: "66666666-6666-4666-8666-666666666666",
      idempotencyKey: acceptedKey,
      channel: "email",
      destination: "supplier@ghumioo.test",
      content: sampleContent,
      correlationId: "77777777-7777-4777-8777-777777777777",
      timeoutMs: 2000,
    });

    // Fresh adapter instance reading the shared durable ledger sees accepted and authoritative not_found.
    const adapter2 = new SimulatedResendEmailAdapter({ ledger: sharedLedger });
    expect((await adapter2.reconcile(acceptedKey)).kind).toBe("accepted");
    expect((await adapter2.reconcile(missingKey)).kind).toBe("not_found");

    // When shared ledger becomes unavailable, reconciliation fails safe to unknown (never not_found).
    available = false;
    expect((await adapter2.reconcile(acceptedKey)).kind).toBe("unknown");
    expect((await adapter2.reconcile(missingKey)).kind).toBe("unknown");
  });
});
