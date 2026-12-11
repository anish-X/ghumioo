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
] as const;
export type NotificationSuppressionReason = (typeof notificationSuppressionReasons)[number];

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
