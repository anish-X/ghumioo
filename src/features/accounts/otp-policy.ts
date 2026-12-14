import type { MatchingEnvironmentConfig } from "@/features/geographic-matching/policy";

const loopbackHosts = new Set(["127.0.0.1", "localhost", "[::1]"]);
const isolatedTestDbPattern = /^\/[a-z0-9_]+_test$/i;

export type OtpPurpose = "verify_account_phone" | "verify_phone_change";

/**
 * Approved provisional local defaults for Phase 6.3B.3B.1A (Stage 1 — Local).
 * Production thresholds and commercial SMS spend caps remain deferred to Stage 2.
 */
export const provisionalOtpDefaults = {
  otpLength: 6,
  ttlSeconds: 300, // 5 minutes
  resendCooldownSeconds: 60, // 60 seconds
  maxAttemptsPerChallenge: 5, // 5 incorrect attempts per challenge
  accountSendLimitPerHour: 5,
  accountSendLimitPerDay: 10,
  destinationSendLimitPerHour: 5,
  destinationSendLimitPerDay: 10,
  // Additional source-level and platform-wide abuse controls (provisional local defaults)
  ipSendLimitPerHour: 15,
  globalSendLimitPerMinute: 60,
  globalSendLimitPerHour: 500,
  aggregateVerifyAttemptsPerHourPerAccount: 15,
  aggregateVerifyAttemptsPerHourPerIp: 30,
  registrationPhoneLimitPerHour: 8,
} as const;

export type OtpPolicyConfig = {
  otpLength: 6;
  ttlSeconds: number;
  resendCooldownSeconds: number;
  maxAttemptsPerChallenge: number;
  accountSendLimitPerHour: number;
  accountSendLimitPerDay: number;
  destinationSendLimitPerHour: number;
  destinationSendLimitPerDay: number;
  ipSendLimitPerHour: number;
  globalSendLimitPerMinute: number;
  globalSendLimitPerHour: number;
  aggregateVerifyAttemptsPerHourPerAccount: number;
  aggregateVerifyAttemptsPerHourPerIp: number;
  registrationPhoneLimitPerHour: number;
};

function boundedInt(raw: string | undefined, fallback: number, min: number, max: number): number {
  if (raw === undefined || raw === "") return fallback;
  const parsed = Number(raw);
  if (!Number.isInteger(parsed) || parsed < min || parsed > max) return fallback;
  return parsed;
}

export function buildOtpPolicyConfig(
  env: Readonly<Record<string, string | undefined>>,
): OtpPolicyConfig {
  return {
    otpLength: 6,
    ttlSeconds: boundedInt(env.GHUMIOO_OTP_TTL_SECONDS, provisionalOtpDefaults.ttlSeconds, 60, 900),
    resendCooldownSeconds: boundedInt(
      env.GHUMIOO_OTP_RESEND_COOLDOWN_SECONDS,
      provisionalOtpDefaults.resendCooldownSeconds,
      5,
      300,
    ),
    maxAttemptsPerChallenge: boundedInt(
      env.GHUMIOO_OTP_MAX_ATTEMPTS,
      provisionalOtpDefaults.maxAttemptsPerChallenge,
      1,
      10,
    ),
    accountSendLimitPerHour: boundedInt(
      env.GHUMIOO_OTP_ACCOUNT_HOUR_LIMIT,
      provisionalOtpDefaults.accountSendLimitPerHour,
      1,
      50,
    ),
    accountSendLimitPerDay: boundedInt(
      env.GHUMIOO_OTP_ACCOUNT_DAY_LIMIT,
      provisionalOtpDefaults.accountSendLimitPerDay,
      1,
      100,
    ),
    destinationSendLimitPerHour: boundedInt(
      env.GHUMIOO_OTP_DEST_HOUR_LIMIT,
      provisionalOtpDefaults.destinationSendLimitPerHour,
      1,
      50,
    ),
    destinationSendLimitPerDay: boundedInt(
      env.GHUMIOO_OTP_DEST_DAY_LIMIT,
      provisionalOtpDefaults.destinationSendLimitPerDay,
      1,
      100,
    ),
    ipSendLimitPerHour: boundedInt(
      env.GHUMIOO_OTP_IP_HOUR_LIMIT,
      provisionalOtpDefaults.ipSendLimitPerHour,
      1,
      200,
    ),
    globalSendLimitPerMinute: boundedInt(
      env.GHUMIOO_OTP_GLOBAL_MIN_LIMIT,
      provisionalOtpDefaults.globalSendLimitPerMinute,
      1,
      5000,
    ),
    globalSendLimitPerHour: boundedInt(
      env.GHUMIOO_OTP_GLOBAL_HOUR_LIMIT,
      provisionalOtpDefaults.globalSendLimitPerHour,
      1,
      50_000,
    ),
    aggregateVerifyAttemptsPerHourPerAccount: boundedInt(
      env.GHUMIOO_OTP_AGGREGATE_VERIFY_HOUR_LIMIT,
      provisionalOtpDefaults.aggregateVerifyAttemptsPerHourPerAccount,
      5,
      50,
    ),
    aggregateVerifyAttemptsPerHourPerIp: boundedInt(
      env.GHUMIOO_OTP_IP_VERIFY_HOUR_LIMIT,
      provisionalOtpDefaults.aggregateVerifyAttemptsPerHourPerIp,
      5,
      200,
    ),
    registrationPhoneLimitPerHour: boundedInt(
      env.GHUMIOO_OTP_REG_PHONE_HOUR_LIMIT,
      provisionalOtpDefaults.registrationPhoneLimitPerHour,
      1,
      50,
    ),
  };
}

export type OtpSimulationGateResult =
  | { allowed: true; mode: "local_simulated" }
  | { allowed: false; reason: string };

/**
 * Pure fail-closed environment gate for Stage 1 local simulated SMS OTP delivery.
 * Rejects Vercel, hosted/production origins, persistent `.local-demo`, unexpected
 * live provider credentials, missing/weak independent `AUTH_OTP_SECRET`, non-`_test`
 * databases, and non-simulated provider configurations.
 */
export function evaluateOtpSimulationGate(
  env: Readonly<Record<string, string | undefined>>,
  config: MatchingEnvironmentConfig | null,
): OtpSimulationGateResult {
  if (env.VERCEL === "1") {
    return { allowed: false, reason: "vercel_disabled" };
  }
  if (env.GHUMIOO_LIVE_OTP_DELIVERY === "true") {
    return { allowed: false, reason: "live_otp_disabled" };
  }
  if (env.GHUMIOO_LIVE_NOTIFICATION_DELIVERY === "true") {
    return { allowed: false, reason: "live_delivery_disabled" };
  }
  if (env.GHUMIOO_HOSTED_NOTIFICATIONS === "true") {
    return { allowed: false, reason: "hosted_disabled" };
  }
  if (env.GHUMIOO_LOCAL_DEMO === "true") {
    return { allowed: false, reason: "persistent_demo_isolated" };
  }
  // Fail closed when unexpected live provider configuration is present in Stage 1.
  if (
    env.SPARROW_SMS_TOKEN?.trim() ||
    env.SPARROW_SMS_API_KEY?.trim() ||
    env.RESEND_API_KEY?.trim()
  ) {
    return { allowed: false, reason: "unexpected_live_provider_config" };
  }
  const provider = env.GHUMIOO_OTP_PROVIDER?.trim();
  if (provider && provider !== "simulated") {
    return { allowed: false, reason: "non_simulated_provider_blocked" };
  }
  if (env.GHUMIOO_OTP_LOCAL_SIMULATION !== "true") {
    return { allowed: false, reason: "otp_simulation_not_enabled" };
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
  if (!config.smtp || !loopbackHosts.has(config.smtp.hostname) || config.smtp.protocol !== "smtp:") {
    return { allowed: false, reason: "loopback_smtp_required" };
  }
  const secret = env.AUTH_OTP_SECRET?.trim() ?? "";
  if (
    secret.length < 32 ||
    secret === env.BETTER_AUTH_SECRET ||
    (env.AUTH_MAIL_KEY && secret === env.AUTH_MAIL_KEY)
  ) {
    return { allowed: false, reason: "missing_or_weak_otp_secret" };
  }
  return { allowed: true, mode: "local_simulated" };
}

export type ContactVerificationStatus =
  | "missing"
  | "unverified"
  | "verified"
  | "pending_replacement";

export type MarketplaceActionKind =
  | "browse_catalogue"
  | "save_travel_draft"
  | "save_supplier_draft"
  | "save_quotation_draft"
  | "cancel_or_withdraw"
  | "account_recovery"
  | "revoke_access"
  | "submit_travel_request"
  | "grant_opportunity_consent"
  | "submit_supplier_application"
  | "submit_independent_quotation"
  | "submit_package_quotation"
  | "accept_independent_quotation"
  | "accept_package_quotation"
  | "confirm_availability"
  | "issue_organization_invitation"
  | "change_membership_role"
  | "submit_operating_location"
  | "initiate_checkout_order";

const VERIFIED_CONTACT_ACTIONS = new Set<MarketplaceActionKind>([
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
]);

export function actionRequiresVerifiedContacts(action: MarketplaceActionKind): boolean {
  return VERIFIED_CONTACT_ACTIONS.has(action);
}

export function isContactEligibleForAction(
  action: MarketplaceActionKind,
  state: { emailVerified: boolean; phoneVerified: boolean },
): boolean {
  if (!actionRequiresVerifiedContacts(action)) return true;
  return state.emailVerified && state.phoneVerified;
}
