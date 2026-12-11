import "server-only";
import type {
  NotificationChannel,
  NotificationFailureCode,
  SimulatedProviderName,
} from "@/features/notifications/contract";
import type { RenderedNotificationContent } from "@/features/notifications/templates";

export type ProviderDispatchRequest = {
  notificationId: string;
  idempotencyKey: string;
  channel: NotificationChannel;
  destination: string;
  content: RenderedNotificationContent;
  correlationId: string;
  timeoutMs: number;
};

export type ProviderDispatchResult =
  | {
      kind: "accepted";
      providerName: SimulatedProviderName;
      providerRef: string;
      simulated: true;
      idempotentReplay?: boolean;
    }
  | {
      kind: "retryable_rejection";
      providerName: SimulatedProviderName;
      failureCode: Extract<NotificationFailureCode, "retryable_rejection" | "timeout_before_acceptance">;
      retryAfterSeconds?: number;
      simulated: true;
    }
  | {
      kind: "throttled";
      providerName: SimulatedProviderName;
      failureCode: "provider_throttled";
      retryAfterSeconds: number;
      simulated: true;
    }
  | {
      kind: "permanent_rejection";
      providerName: SimulatedProviderName;
      failureCode: Extract<NotificationFailureCode, "permanent_rejection" | "invalid_destination">;
      simulated: true;
    }
  | {
      kind: "ambiguous";
      providerName: SimulatedProviderName;
      failureCode: Extract<NotificationFailureCode, "timeout_unknown_acceptance" | "unknown_acceptance">;
      simulated: true;
    };

export type ProviderReconciliationResult =
  | { kind: "accepted"; providerName: SimulatedProviderName; providerRef: string; simulated: true }
  | { kind: "not_found"; providerName: SimulatedProviderName; simulated: true }
  | { kind: "unsupported"; providerName: SimulatedProviderName; simulated: true }
  | { kind: "unknown"; providerName: SimulatedProviderName; simulated: true };

export type SimulatedFaultMode =
  | { mode: "accept"; latencyMs?: number }
  | { mode: "retryable_rejection"; latencyMs?: number; retryAfterSeconds?: number }
  | { mode: "throttled"; retryAfterSeconds: number; latencyMs?: number }
  | { mode: "permanent_rejection"; invalidDestination?: boolean; latencyMs?: number }
  | { mode: "timeout_before_acceptance"; delayMs?: number }
  | { mode: "timeout_after_possible_acceptance"; recordAccepted: boolean; delayMs?: number }
  | { mode: "crash_after_acceptance"; onCrash?: () => Promise<void> | void }
  | { mode: "unknown_network_error"; recordAccepted?: boolean };

export type SimulatedDeliveryRecord = {
  idempotencyKey: string;
  notificationId: string;
  correlationId: string;
  providerRef: string;
  acceptedAt: Date;
  dispatchCount: number;
  contentPreviewLength: number;
  /** Redacted destination classification only; raw recipient address is never logged. */
  destinationKind: "synthetic_email" | "synthetic_sms";
};

export interface NotificationProviderAdapter {
  readonly providerName: SimulatedProviderName;
  readonly channel: NotificationChannel;
  readonly simulated: true;
  readonly supportsIdempotencyReconciliation: boolean;
  dispatch(request: ProviderDispatchRequest): Promise<ProviderDispatchResult>;
  reconcile(idempotencyKey: string): Promise<ProviderReconciliationResult>;
}
