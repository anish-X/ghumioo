import type { MatchingEnvironmentConfig } from "@/features/geographic-matching/policy";
import type {
  NotificationChannel,
  NotificationFailureCode,
  NotificationState,
} from "./contract";

const loopbackHosts = new Set(["127.0.0.1", "localhost", "[::1]"]);
const isolatedTestDbPattern = /^\/[a-z0-9_]+_test$/i;

export const approvedRoutineSmsDeliveryWindowLabel = "07:00–22:00 Nepal Time (Asia/Kathmandu)";

/**
 * Provisional local engineering defaults for Phase 6.3B.3A / 6.3B.3B.1B Stage 1.
 * Routine opportunity SMS quiet hours (22:00–07:00 NPT, allowing 07:00 inclusive to
 * 22:00 exclusive NPT) are activated for local simulation per approved policy.
 * Account verification OTPs remain 24/7 and independent of marketplace quiet hours.
 * Worker batch/concurrency/rate defaults remain provisional local values, NOT production SLOs.
 */
export const provisionalNotificationDefaults = {
  batchSize: 25,
  concurrency: 5,
  maxAttempts: 5,
  initialRetryDelaySeconds: 30,
  maxRetryDelaySeconds: 1800,
  leaseSeconds: 30,
  providerTimeoutMs: 5000,
  pollIntervalMs: 2000,
  emailEnabled: true,
  smsEnabled: true,
  globalRateLimitPerMinute: {
    email: 120,
    sms: 60,
  },
  orgRateLimitPerHour: {
    email: 60,
    sms: 30,
  },
  recipientRateLimitPerMinute: {
    email: 15,
    sms: 10,
  },
  quietHours: {
    enabled: true,
    startHourNpt: 22,
    endHourNpt: 7,
    channels: ["sms"] as readonly NotificationChannel[],
  },
} as const;

export type QuietHoursPolicy = {
  enabled: boolean;
  startHourNpt: number;
  endHourNpt: number;
  channels: readonly NotificationChannel[];
};

export type NotificationRateLimits = {
  globalPerMinute: Readonly<Record<NotificationChannel, number>>;
  orgPerHour: Readonly<Record<NotificationChannel, number>>;
  recipientPerMinute: Readonly<Record<NotificationChannel, number>>;
};

export type NotificationWorkerConfig = {
  workerId: string;
  batchSize: number;
  concurrency: number;
  maxAttempts: number;
  initialRetryDelaySeconds: number;
  maxRetryDelaySeconds: number;
  leaseSeconds: number;
  providerTimeoutMs: number;
  pollIntervalMs: number;
  emailEnabled: boolean;
  smsEnabled: boolean;
  rateLimits: NotificationRateLimits;
  quietHours: QuietHoursPolicy;
};

export type NotificationWorkerGateResult =
  | { allowed: true; mode: "local_simulated" }
  | { allowed: false; reason: string };

function isLoopbackUnauthenticatedSmtp(smtp: MatchingEnvironmentConfig["smtp"]): boolean {
  return Boolean(smtp && loopbackHosts.has(smtp.hostname) && smtp.protocol === "smtp:" && !smtp.username && !smtp.password);
}

// The Tours pilot uses in-app communication only. Retaining a profile during
// revocation, expiry or malformed configuration must keep external delivery closed.
export function toursPilotExternalDeliveryClosed(env: Readonly<Record<string, string | undefined>>): boolean {
  const enabled = env.GHUMIOO_HOSTED_TOURS_PILOT_ENABLED;
  return Boolean((enabled && enabled !== "false") || env.GHUMIOO_HOSTED_TOURS_PILOT_PROFILE?.trim());
}

/**
 * Pure fail-closed environment gate for Stage 1 local simulated notification worker.
 * Live delivery, hosted execution, Vercel, persistent local demo, non-_test DBs,
 * and unexpected provider selections are always rejected.
 */
export function evaluateNotificationWorkerGate(
  env: Readonly<Record<string, string | undefined>>,
  config: MatchingEnvironmentConfig | null,
): NotificationWorkerGateResult {
  if (toursPilotExternalDeliveryClosed(env)) {
    return { allowed: false, reason: "tours_pilot_in_app_only" };
  }
  if (env.VERCEL === "1") {
    return { allowed: false, reason: "vercel_disabled" };
  }
  if (env.GHUMIOO_HOSTED_NOTIFICATIONS === "true") {
    return { allowed: false, reason: "hosted_notifications_disabled" };
  }
  if (env.GHUMIOO_LIVE_NOTIFICATION_DELIVERY === "true") {
    return { allowed: false, reason: "live_delivery_disabled" };
  }
  if (env.GHUMIOO_LOCAL_DEMO === "true") {
    return { allowed: false, reason: "persistent_demo_isolated" };
  }
  const provider = env.GHUMIOO_NOTIFICATION_PROVIDER?.trim();
  if (provider && provider !== "simulated") {
    return { allowed: false, reason: "non_simulated_provider_blocked" };
  }
  if (env.GHUMIOO_NOTIFICATION_WORKER_LOCAL_SIMULATION !== "true") {
    return { allowed: false, reason: "worker_flag_not_enabled" };
  }
  if (env.AUTH_LOCAL_TEST_MODE !== "true") {
    return { allowed: false, reason: "local_test_mode_required" };
  }
  if (!config || !config.local || config.demo || config.vercel || !config.isolatedTest) {
    return { allowed: false, reason: "isolated_local_config_required" };
  }
  if (!loopbackHosts.has(config.database.hostname) || !isolatedTestDbPattern.test(config.database.pathname)) {
    return { allowed: false, reason: "loopback_test_database_required" };
  }
  if (!isLoopbackUnauthenticatedSmtp(config.smtp)) {
    return { allowed: false, reason: "loopback_smtp_required" };
  }
  return { allowed: true, mode: "local_simulated" };
}

function boundedInt(raw: string | number | undefined, fallback: number, min: number, max: number): number {
  if (raw === undefined || raw === "") return fallback;
  const parsed = Number(raw);
  if (!Number.isInteger(parsed) || parsed < min || parsed > max) return fallback;
  return parsed;
}

function parseBool(raw: string | boolean | undefined, fallback: boolean): boolean {
  if (typeof raw === "boolean") return raw;
  if (raw === "true") return true;
  if (raw === "false") return false;
  return fallback;
}

export function buildNotificationWorkerConfig(
  env: Readonly<Record<string, string | undefined>>,
  overrides: Partial<NotificationWorkerConfig> = {},
): NotificationWorkerConfig {
  const quietChannelsRaw = env.GHUMIOO_NOTIFICATION_QUIET_CHANNELS;
  const parsedQuietChannels: NotificationChannel[] = quietChannelsRaw
    ? quietChannelsRaw
        .split(",")
        .map((c) => c.trim())
        .filter((c): c is NotificationChannel => c === "email" || c === "sms")
    : [...provisionalNotificationDefaults.quietHours.channels];

  const base: NotificationWorkerConfig = {
    workerId: overrides.workerId ?? (env.GHUMIOO_NOTIFICATION_WORKER_ID?.trim() || "local-notif-worker-1"),
    batchSize: boundedInt(env.GHUMIOO_NOTIFICATION_BATCH_SIZE, provisionalNotificationDefaults.batchSize, 1, 100),
    concurrency: boundedInt(env.GHUMIOO_NOTIFICATION_CONCURRENCY, provisionalNotificationDefaults.concurrency, 1, 20),
    maxAttempts: boundedInt(env.GHUMIOO_NOTIFICATION_MAX_ATTEMPTS, provisionalNotificationDefaults.maxAttempts, 1, 10),
    initialRetryDelaySeconds: boundedInt(
      env.GHUMIOO_NOTIFICATION_INITIAL_RETRY_SECONDS,
      provisionalNotificationDefaults.initialRetryDelaySeconds,
      1,
      300,
    ),
    maxRetryDelaySeconds: boundedInt(
      env.GHUMIOO_NOTIFICATION_MAX_RETRY_SECONDS,
      provisionalNotificationDefaults.maxRetryDelaySeconds,
      5,
      86_400,
    ),
    leaseSeconds: boundedInt(env.GHUMIOO_NOTIFICATION_LEASE_SECONDS, provisionalNotificationDefaults.leaseSeconds, 5, 300),
    providerTimeoutMs: boundedInt(
      env.GHUMIOO_NOTIFICATION_PROVIDER_TIMEOUT_MS,
      provisionalNotificationDefaults.providerTimeoutMs,
      50,
      30_000,
    ),
    pollIntervalMs: boundedInt(
      env.GHUMIOO_NOTIFICATION_POLL_INTERVAL_MS,
      provisionalNotificationDefaults.pollIntervalMs,
      50,
      60_000,
    ),
    emailEnabled: parseBool(env.GHUMIOO_NOTIFICATION_EMAIL_ENABLED, provisionalNotificationDefaults.emailEnabled),
    smsEnabled: parseBool(env.GHUMIOO_NOTIFICATION_SMS_ENABLED, provisionalNotificationDefaults.smsEnabled),
    rateLimits: {
      globalPerMinute: {
        email: boundedInt(
          env.GHUMIOO_NOTIFICATION_GLOBAL_EMAIL_PER_MIN,
          provisionalNotificationDefaults.globalRateLimitPerMinute.email,
          1,
          100_000,
        ),
        sms: boundedInt(
          env.GHUMIOO_NOTIFICATION_GLOBAL_SMS_PER_MIN,
          provisionalNotificationDefaults.globalRateLimitPerMinute.sms,
          1,
          100_000,
        ),
      },
      orgPerHour: {
        email: boundedInt(
          env.GHUMIOO_NOTIFICATION_ORG_EMAIL_PER_HOUR,
          provisionalNotificationDefaults.orgRateLimitPerHour.email,
          1,
          100_000,
        ),
        sms: boundedInt(
          env.GHUMIOO_NOTIFICATION_ORG_SMS_PER_HOUR,
          provisionalNotificationDefaults.orgRateLimitPerHour.sms,
          1,
          100_000,
        ),
      },
      recipientPerMinute: {
        email: boundedInt(
          env.GHUMIOO_NOTIFICATION_RECIPIENT_EMAIL_PER_MIN,
          provisionalNotificationDefaults.recipientRateLimitPerMinute.email,
          1,
          10_000,
        ),
        sms: boundedInt(
          env.GHUMIOO_NOTIFICATION_RECIPIENT_SMS_PER_MIN,
          provisionalNotificationDefaults.recipientRateLimitPerMinute.sms,
          1,
          10_000,
        ),
      },
    },
    quietHours: {
      enabled: parseBool(env.GHUMIOO_NOTIFICATION_QUIET_HOURS_ENABLED, provisionalNotificationDefaults.quietHours.enabled),
      startHourNpt: boundedInt(
        env.GHUMIOO_NOTIFICATION_QUIET_START_HOUR_NPT,
        provisionalNotificationDefaults.quietHours.startHourNpt,
        0,
        23,
      ),
      endHourNpt: boundedInt(
        env.GHUMIOO_NOTIFICATION_QUIET_END_HOUR_NPT,
        provisionalNotificationDefaults.quietHours.endHourNpt,
        0,
        23,
      ),
      channels: parsedQuietChannels.length > 0 ? parsedQuietChannels : ["sms"],
    },
  };

  return {
    ...base,
    ...overrides,
    rateLimits: overrides.rateLimits ?? base.rateLimits,
    quietHours: overrides.quietHours ?? base.quietHours,
  };
}

export type RetryDecisionInput = {
  attemptCount: number;
  maxAttempts: number;
  initialDelaySeconds: number;
  maxDelaySeconds: number;
  retryAfterSeconds?: number;
  now: Date;
  opportunityExpiresAt: Date;
  random?: () => number;
};

export type RetryDecision =
  | { kind: "retry"; delaySeconds: number; nextAttemptAt: Date }
  | { kind: "terminal"; failureCode: "max_attempts_exceeded" | "opportunity_expired_during_retry" };

/**
 * Deterministic bounded exponential backoff with ±25% jitter, provider Retry-After
 * floor, max-attempts enforcement, and opportunity expiration cutoff.
 */
export function computeRetryDecision(input: RetryDecisionInput): RetryDecision {
  if (input.attemptCount >= input.maxAttempts) {
    return { kind: "terminal", failureCode: "max_attempts_exceeded" };
  }
  const exponent = Math.max(0, input.attemptCount - 1);
  const rawBase = input.initialDelaySeconds * 2 ** exponent;
  const capped = Math.min(rawBase, input.maxDelaySeconds);
  const rng = Math.min(1, Math.max(0, (input.random ?? Math.random)()));
  // Jitter in [0.75, 1.25] of capped delay, bounded by maxDelaySeconds.
  const jitterFactor = 0.75 + rng * 0.5;
  const jittered = Math.min(input.maxDelaySeconds, Math.max(1, Math.round(capped * jitterFactor)));
  const retryFloor = input.retryAfterSeconds !== undefined ? Math.max(0, Math.ceil(input.retryAfterSeconds)) : 0;
  const delaySeconds = Math.min(Math.max(jittered, retryFloor), Math.max(input.maxDelaySeconds, retryFloor));
  const nextAttemptAt = new Date(input.now.getTime() + delaySeconds * 1000);
  if (nextAttemptAt.getTime() >= input.opportunityExpiresAt.getTime()) {
    return { kind: "terminal", failureCode: "opportunity_expired_during_retry" };
  }
  return { kind: "retry", delaySeconds, nextAttemptAt };
}

const NPT_OFFSET_MS = (5 * 60 + 45) * 60 * 1000;

export type QuietHoursEvaluation =
  | { deferred: false }
  | { deferred: true; resumeAt: Date };

/**
 * Evaluates whether `now` falls inside configured Nepal Time (UTC+05:45) quiet hours
 * for the given channel. Returns the exact next UTC resume timestamp when deferred.
 */
export function evaluateQuietHours(
  now: Date,
  policy: QuietHoursPolicy,
  channel: NotificationChannel,
): QuietHoursEvaluation {
  if (!policy.enabled || !policy.channels.includes(channel)) {
    return { deferred: false };
  }
  if (policy.startHourNpt === policy.endHourNpt) {
    return { deferred: false };
  }
  const nptMs = now.getTime() + NPT_OFFSET_MS;
  const nptDate = new Date(nptMs);
  const hour = nptDate.getUTCHours();

  const wrapsMidnight = policy.startHourNpt > policy.endHourNpt;
  const inQuietWindow = wrapsMidnight
    ? hour >= policy.startHourNpt || hour < policy.endHourNpt
    : hour >= policy.startHourNpt && hour < policy.endHourNpt;

  if (!inQuietWindow) {
    return { deferred: false };
  }

  const resumeNpt = new Date(
    Date.UTC(
      nptDate.getUTCFullYear(),
      nptDate.getUTCMonth(),
      nptDate.getUTCDate(),
      policy.endHourNpt,
      0,
      0,
      0,
    ),
  );
  if (wrapsMidnight && hour >= policy.startHourNpt) {
    resumeNpt.setUTCDate(resumeNpt.getUTCDate() + 1);
  }
  const resumeAt = new Date(resumeNpt.getTime() - NPT_OFFSET_MS);
  return { deferred: true, resumeAt };
}

export type ProviderOutcomeClassification = {
  targetState: Extract<NotificationState, "PROVIDER_ACCEPTED" | "RETRY_SCHEDULED" | "FAILED_TERMINAL" | "AMBIGUOUS">;
  failureCode: NotificationFailureCode | null;
  retryable: boolean;
  ambiguous: boolean;
};

export function classifyFailureCode(code: NotificationFailureCode): ProviderOutcomeClassification {
  switch (code) {
    case "retryable_rejection":
    case "provider_throttled":
    case "timeout_before_acceptance":
    case "rate_limited":
    case "quiet_hours":
      return { targetState: "RETRY_SCHEDULED", failureCode: code, retryable: true, ambiguous: false };
    case "timeout_unknown_acceptance":
    case "unknown_acceptance":
    case "worker_crashed_during_dispatch":
      return { targetState: "AMBIGUOUS", failureCode: code, retryable: false, ambiguous: true };
    case "permanent_rejection":
    case "invalid_destination":
    case "max_attempts_exceeded":
    case "opportunity_expired_during_retry":
    case "configuration_invalid":
    case "operator_abandoned":
      return { targetState: "FAILED_TERMINAL", failureCode: code, retryable: false, ambiguous: false };
  }
}

/**
 * Strict synthetic destination guards for Stage 1 local simulation.
 * Prevents real supplier email domains or real Nepal phone numbers from ever
 * entering simulated adapters.
 */
export function isSyntheticTestEmail(email: string): boolean {
  return /^[a-z0-9._+%-]+@[a-z0-9.-]+\.(?:test|example|invalid)$/i.test(email.trim());
}

export function isSyntheticTestPhoneE164(phone: string): boolean {
  // Restricted strictly to synthetic reserved test block +9779800000000 - +9779800009999
  // or +15550100000 - +15550199999.
  return /^(?:\+977980000\d{4}|\+155501\d{5})$/.test(phone.trim());
}
