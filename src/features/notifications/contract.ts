import { createHash } from "node:crypto";
import {
  realWorldPackageMatchingPolicy,
  realWorldServiceMatchingPolicy,
  type RealWorldMatchingPolicy,
} from "@/features/geographic-matching/policy";

export const notificationChannels = ["email", "sms"] as const;
export type NotificationChannel = (typeof notificationChannels)[number];

export const notificationPurposes = ["opportunity_issued"] as const;
export type NotificationPurpose = (typeof notificationPurposes)[number];

export const notificationTemplateKeys = [
  "supplier-opportunity-v1",
  "supplier-package-opportunity-v1",
] as const;
export type NotificationTemplateKey = (typeof notificationTemplateKeys)[number];

export const notificationStates = [
  "PENDING",
  "CLAIMED",
  "DISPATCHING",
  "RETRY_SCHEDULED",
  "PROVIDER_ACCEPTED",
  "SUPPRESSED",
  "FAILED_TERMINAL",
  "AMBIGUOUS",
] as const;
export type NotificationState = (typeof notificationStates)[number];

export const terminalNotificationStates = [
  "PROVIDER_ACCEPTED",
  "SUPPRESSED",
  "FAILED_TERMINAL",
] as const;
export type TerminalNotificationState = (typeof terminalNotificationStates)[number];

export const notificationFailureCodes = [
  "retryable_rejection",
  "provider_throttled",
  "permanent_rejection",
  "invalid_destination",
  "timeout_before_acceptance",
  "timeout_unknown_acceptance",
  "unknown_acceptance",
  "worker_crashed_during_dispatch",
  "max_attempts_exceeded",
  "opportunity_expired_during_retry",
  "rate_limited",
  "quiet_hours",
  "configuration_invalid",
  "operator_abandoned",
] as const;
export type NotificationFailureCode = (typeof notificationFailureCodes)[number];

export const notificationSuppressionReasons = [
  "opportunity_revoked",
  "opportunity_expired",
  "request_withdrawn",
  "request_superseded",
  "consent_withdrawn",
  "customer_auth_changed",
  "supplier_suspended",
  "geographic_grant_revoked",
  "recipient_membership_revoked",
  "recipient_unauthorized_role",
  "recipient_ineligible",
  "unverified_destination",
  "unsafe_recipient_domain",
  "channel_disabled",
  "recipient_preference_disabled",
  "policy_closed",
  "organization_sms_disabled",
  "no_primary_sms_recipient",
  "not_primary_sms_recipient",
  "recipient_sms_consent_missing",
  "recipient_phone_generation_stale",
  "organization_sms_reservation_mismatch",
  "duplicate_organization_sms_policy",
] as const;
export type NotificationSuppressionReason = (typeof notificationSuppressionReasons)[number];

export const smsConsentStatuses = ["authorized", "withdrawn", "revoked", "not_authorized"] as const;
export type SmsConsentStatus = (typeof smsConsentStatuses)[number];

export const smsConsentRevocationReasons = [
  "recipient_withdrew",
  "personal_phone_changed",
  "personal_phone_revoked",
  "membership_revoked",
  "role_ineligible",
  "user_inactive",
] as const;
export type SmsConsentRevocationReason = (typeof smsConsentRevocationReasons)[number];

export const notificationAttemptOutcomes = [
  "DISPATCH_STARTED",
  "PROVIDER_ACCEPTED",
  "RETRYABLE_REJECTION",
  "THROTTLED",
  "PERMANENT_REJECTION",
  "AMBIGUOUS",
  "SUPPRESSED",
  "DEFERRED",
  "CLAIM_EXPIRED_BEFORE_DISPATCH",
  "WORKER_CRASHED_DURING_DISPATCH",
  "RECONCILED_ACCEPTED",
  "RECONCILED_NOT_FOUND",
  "OPERATOR_RESOLVED",
] as const;
export type NotificationAttemptOutcome = (typeof notificationAttemptOutcomes)[number];

export type SimulatedProviderName = "simulated-resend" | "simulated-sparrow-sms";

export const allowedNotificationTransitions: Readonly<Record<NotificationState, readonly NotificationState[]>> = {
  PENDING: ["CLAIMED", "SUPPRESSED"],
  CLAIMED: ["DISPATCHING", "PENDING", "RETRY_SCHEDULED", "SUPPRESSED", "FAILED_TERMINAL"],
  DISPATCHING: ["PROVIDER_ACCEPTED", "RETRY_SCHEDULED", "FAILED_TERMINAL", "AMBIGUOUS", "SUPPRESSED"],
  RETRY_SCHEDULED: ["CLAIMED", "SUPPRESSED", "FAILED_TERMINAL"],
  AMBIGUOUS: ["PROVIDER_ACCEPTED", "RETRY_SCHEDULED", "PENDING", "FAILED_TERMINAL", "SUPPRESSED"],
  PROVIDER_ACCEPTED: [],
  SUPPRESSED: [],
  FAILED_TERMINAL: [],
};

export function isTerminalNotificationState(state: NotificationState): state is TerminalNotificationState {
  return state === "PROVIDER_ACCEPTED" || state === "SUPPRESSED" || state === "FAILED_TERMINAL";
}

export function isValidNotificationTransition(from: NotificationState, to: NotificationState): boolean {
  return allowedNotificationTransitions[from].includes(to);
}

export function templateKeyForMatchPolicy(policy: RealWorldMatchingPolicy): NotificationTemplateKey {
  if (policy === realWorldPackageMatchingPolicy) return "supplier-package-opportunity-v1";
  if (policy === realWorldServiceMatchingPolicy) return "supplier-opportunity-v1";
  throw new Error(`Unsupported real-world matching policy: ${String(policy)}`);
}

export type NotificationIdentityInput = {
  opportunityId: string;
  recipientId: string;
  channel: NotificationChannel;
  purpose?: NotificationPurpose;
};

/**
 * Deterministic canonical logical notification key used for database-level
 * deduplication and stable provider idempotency across retries.
 */
export function buildLogicalNotificationKey(input: NotificationIdentityInput): string {
  const purpose = input.purpose ?? "opportunity_issued";
  return `${input.opportunityId}:${input.recipientId}:${input.channel}:${purpose}`;
}

export function buildNotificationIdempotencyKey(input: NotificationIdentityInput): string {
  const canonical = buildLogicalNotificationKey(input);
  const digest = createHash("sha256").update(canonical, "utf8").digest("hex").slice(0, 40);
  return `ghm-notif-v1:${digest}`;
}

export type PrimarySmsEligibilityInput = {
  organizationActive: boolean;
  organizationType: string;
  membershipActive: boolean;
  membershipRole: string;
  userActive: boolean;
  emailVerified: boolean;
  phoneVerified: boolean;
  consentStatus: SmsConsentStatus;
  consentPhoneGenerationMatches: boolean;
  consentAuthGenerationMatches: boolean;
  consentMembershipGenerationMatches: boolean;
  personalSmsPreferenceEnabled: boolean;
  organizationSmsEnabled: boolean;
};

export type PrimarySmsEligibilityResult = {
  canBeDesignated: boolean;
  canReceiveDispatch: boolean;
  blockingReason:
    | null
    | "supplier_suspended"
    | "recipient_membership_revoked"
    | "recipient_unauthorized_role"
    | "recipient_ineligible"
    | "unverified_destination"
    | "recipient_sms_consent_missing"
    | "recipient_phone_generation_stale"
    | "recipient_preference_disabled"
    | "organization_sms_disabled";
};

/**
 * Pure policy evaluation for whether a supplier member is eligible to be designated
 * as the organization's single primary SMS recipient and receive SMS opportunity alerts.
 * Personal mobile verification alone NEVER implies consent.
 */
export function evaluatePrimarySmsRecipientEligibility(
  input: PrimarySmsEligibilityInput,
): PrimarySmsEligibilityResult {
  if (!input.organizationActive || input.organizationType !== "supplier") {
    return { canBeDesignated: false, canReceiveDispatch: false, blockingReason: "supplier_suspended" };
  }
  if (!input.membershipActive) {
    return { canBeDesignated: false, canReceiveDispatch: false, blockingReason: "recipient_membership_revoked" };
  }
  if (input.membershipRole !== "owner" && input.membershipRole !== "admin") {
    return { canBeDesignated: false, canReceiveDispatch: false, blockingReason: "recipient_unauthorized_role" };
  }
  if (!input.userActive || !input.emailVerified) {
    return { canBeDesignated: false, canReceiveDispatch: false, blockingReason: "recipient_ineligible" };
  }
  if (!input.phoneVerified) {
    return { canBeDesignated: false, canReceiveDispatch: false, blockingReason: "unverified_destination" };
  }
  if (input.consentStatus !== "authorized") {
    return { canBeDesignated: false, canReceiveDispatch: false, blockingReason: "recipient_sms_consent_missing" };
  }
  if (!input.consentPhoneGenerationMatches) {
    return { canBeDesignated: false, canReceiveDispatch: false, blockingReason: "recipient_phone_generation_stale" };
  }
  if (!input.consentAuthGenerationMatches || !input.consentMembershipGenerationMatches) {
    return { canBeDesignated: false, canReceiveDispatch: false, blockingReason: "recipient_ineligible" };
  }
  if (!input.personalSmsPreferenceEnabled) {
    return { canBeDesignated: false, canReceiveDispatch: false, blockingReason: "recipient_preference_disabled" };
  }
  if (!input.organizationSmsEnabled) {
    return { canBeDesignated: true, canReceiveDispatch: false, blockingReason: "organization_sms_disabled" };
  }
  return { canBeDesignated: true, canReceiveDispatch: true, blockingReason: null };
}

export type NotificationPreferencePrecedenceInput = {
  channel: "in_app" | NotificationChannel;
  organizationSmsEnabled: boolean;
  isDesignatedPrimarySms: boolean;
  recipientConsentedSms: boolean;
  personalEmailEnabled: boolean;
  personalSmsEnabled: boolean;
};

/**
 * Pure preference precedence resolver:
 * - In-app notifications remain available for authorized supplier recipients 24/7.
 * - Email depends solely on the recipient's personal email preference (independent of SMS).
 * - SMS requires BOTH organization enablement, primary designation, recipient consent,
 *   AND personal SMS preference (an admin can never override a recipient's personal opt-out).
 */
export function evaluateNotificationPreferencePrecedence(
  input: NotificationPreferencePrecedenceInput,
): { allowed: boolean; reason: string | null } {
  if (input.channel === "in_app") {
    return { allowed: true, reason: null };
  }
  if (input.channel === "email") {
    return input.personalEmailEnabled
      ? { allowed: true, reason: null }
      : { allowed: false, reason: "recipient_preference_disabled" };
  }
  if (!input.organizationSmsEnabled) {
    return { allowed: false, reason: "organization_sms_disabled" };
  }
  if (!input.isDesignatedPrimarySms) {
    return { allowed: false, reason: "not_primary_sms_recipient" };
  }
  if (!input.recipientConsentedSms) {
    return { allowed: false, reason: "recipient_sms_consent_missing" };
  }
  if (!input.personalSmsEnabled) {
    return { allowed: false, reason: "recipient_preference_disabled" };
  }
  return { allowed: true, reason: null };
}

export type NotificationStatusPresentation = {
  label: string;
  detail: string;
  tone: "neutral" | "info" | "success" | "warning" | "danger";
  isSimulatedAcceptance: boolean;
};

/**
 * Accurately distinguishes Stage 1 simulated provider acceptance from confirmed real delivery,
 * unknown acceptance (AMBIGUOUS quarantine), pre-dispatch suppression, and terminal failure.
 */
export function presentNotificationJobStatus(
  state: NotificationState,
  deliveryMode: string = "local_simulated",
): NotificationStatusPresentation {
  const simulated = deliveryMode === "local_simulated";
  switch (state) {
    case "PENDING":
      return {
        label: "Pending",
        detail: "Queued for worker claim and pre-dispatch revalidation.",
        tone: "neutral",
        isSimulatedAcceptance: false,
      };
    case "CLAIMED":
      return {
        label: "Claimed",
        detail: "Leased by a worker for authorization revalidation.",
        tone: "info",
        isSimulatedAcceptance: false,
      };
    case "DISPATCHING":
      return {
        label: "Dispatching",
        detail: "Dispatch started; awaiting provider outcome.",
        tone: "info",
        isSimulatedAcceptance: false,
      };
    case "RETRY_SCHEDULED":
      return {
        label: "Deferred / retry scheduled",
        detail: "Waiting for backoff window, rate limit, or Nepal Time SMS delivery window.",
        tone: "warning",
        isSimulatedAcceptance: false,
      };
    case "PROVIDER_ACCEPTED":
      return {
        label: simulated ? "Simulated provider accepted" : "Provider accepted",
        detail: simulated
          ? "Accepted by the isolated local Stage 1 simulator. Not a confirmed real delivery."
          : "Accepted by the provider; final handset or inbox delivery is tracked separately.",
        tone: "success",
        isSimulatedAcceptance: simulated,
      };
    case "SUPPRESSED":
      return {
        label: "Suppressed before dispatch",
        detail: "Blocked by pre-dispatch authorization, consent, preference, or expiration policy.",
        tone: "neutral",
        isSimulatedAcceptance: false,
      };
    case "FAILED_TERMINAL":
      return {
        label: "Failed terminally",
        detail: "Stopped permanently after exhaustion, permanent rejection, or operator abandonment.",
        tone: "danger",
        isSimulatedAcceptance: false,
      };
    case "AMBIGUOUS":
      return {
        label: "Unknown acceptance (quarantined)",
        detail: "Prior provider acceptance is uncertain. Automatic resend is blocked.",
        tone: "warning",
        isSimulatedAcceptance: false,
      };
  }
}
