import "server-only";
import { createHash } from "node:crypto";
import { isSyntheticTestPhoneE164 } from "@/features/notifications/policy";
import { assertPrivacySafeNotificationContent } from "@/features/notifications/templates";
import type {
  NotificationProviderAdapter,
  ProviderDispatchRequest,
  ProviderDispatchResult,
  ProviderReconciliationResult,
  SimulatedDeliveryRecord,
  SimulatedFaultMode,
} from "./contract";
import { SimulatedWorkerCrashError } from "./simulated-resend";

export type SimulatedSparrowOptions = {
  defaultFault?: SimulatedFaultMode;
  faultSequence?: SimulatedFaultMode[];
  faultByIdempotencyKey?: Map<string, SimulatedFaultMode[]>;
  now?: () => Date;
};

/**
 * Deterministic Stage 1 simulated Sparrow SMS adapter.
 * - Zero network requests; never loads or requires Sparrow SMS credentials.
 * - Enforces reserved synthetic E.164 test numbers only.
 * - Deliberately models `supportsIdempotencyReconciliation = false` because SMS gateways
 *   cannot be assumed to offer verified idempotent replay/reconciliation by default.
 */
export class SimulatedSparrowSmsAdapter implements NotificationProviderAdapter {
  readonly providerName = "simulated-sparrow-sms" as const;
  readonly channel = "sms" as const;
  readonly simulated = true as const;
  readonly supportsIdempotencyReconciliation = false as const;

  private readonly deliveries: SimulatedDeliveryRecord[] = [];
  private readonly defaultFault: SimulatedFaultMode;
  private readonly faultSequence: SimulatedFaultMode[];
  private readonly faultByKey: Map<string, SimulatedFaultMode[]>;
  private readonly now: () => Date;
  private callCount = 0;

  constructor(options: SimulatedSparrowOptions = {}) {
    this.defaultFault = options.defaultFault ?? { mode: "accept" };
    this.faultSequence = [...(options.faultSequence ?? [])];
    this.faultByKey = options.faultByIdempotencyKey ?? new Map();
    this.now = options.now ?? (() => new Date());
  }

  enqueueFault(fault: SimulatedFaultMode, idempotencyKey?: string) {
    if (idempotencyKey) {
      const list = this.faultByKey.get(idempotencyKey) ?? [];
      list.push(fault);
      this.faultByKey.set(idempotencyKey, list);
      return;
    }
    this.faultSequence.push(fault);
  }

  get totalCalls(): number {
    return this.callCount;
  }

  get acceptedRecords(): readonly SimulatedDeliveryRecord[] {
    return this.deliveries;
  }

  private nextFault(idempotencyKey: string): SimulatedFaultMode {
    const keyQueue = this.faultByKey.get(idempotencyKey);
    if (keyQueue && keyQueue.length > 0) {
      return keyQueue.shift()!;
    }
    if (this.faultSequence.length > 0) {
      return this.faultSequence.shift()!;
    }
    return this.defaultFault;
  }

  private recordAcceptance(request: ProviderDispatchRequest): string {
    const seq = this.deliveries.length + 1;
    const suffix = createHash("sha256")
      .update(`sim-sparrow:${request.idempotencyKey}:${seq}`)
      .digest("hex")
      .slice(0, 16);
    const providerRef = `sim-sparrow:${suffix}`;
    this.deliveries.push({
      idempotencyKey: request.idempotencyKey,
      notificationId: request.notificationId,
      correlationId: request.correlationId,
      providerRef,
      acceptedAt: this.now(),
      dispatchCount: 1,
      contentPreviewLength: request.content.text.length,
      destinationKind: "synthetic_sms",
    });
    return providerRef;
  }

  async dispatch(request: ProviderDispatchRequest): Promise<ProviderDispatchResult> {
    this.callCount += 1;
    if (request.channel !== "sms" || request.content.channel !== "sms") {
      return {
        kind: "permanent_rejection",
        providerName: this.providerName,
        failureCode: "permanent_rejection",
        simulated: true,
      };
    }
    assertPrivacySafeNotificationContent(request.content);
    if (!isSyntheticTestPhoneE164(request.destination)) {
      return {
        kind: "permanent_rejection",
        providerName: this.providerName,
        failureCode: "invalid_destination",
        simulated: true,
      };
    }

    const fault = this.nextFault(request.idempotencyKey);
    const delayMs = "latencyMs" in fault && fault.latencyMs ? fault.latencyMs : 0;
    if (delayMs > 0) {
      if (delayMs > request.timeoutMs) {
        await new Promise((resolve) => setTimeout(resolve, request.timeoutMs));
        return {
          kind: "ambiguous",
          providerName: this.providerName,
          failureCode: "timeout_unknown_acceptance",
          simulated: true,
        };
      }
      await new Promise((resolve) => setTimeout(resolve, delayMs));
    }

    switch (fault.mode) {
      case "accept": {
        const ref = this.recordAcceptance(request);
        return {
          kind: "accepted",
          providerName: this.providerName,
          providerRef: ref,
          simulated: true,
        };
      }
      case "retryable_rejection":
        return {
          kind: "retryable_rejection",
          providerName: this.providerName,
          failureCode: "retryable_rejection",
          retryAfterSeconds: fault.retryAfterSeconds,
          simulated: true,
        };
      case "throttled":
        return {
          kind: "throttled",
          providerName: this.providerName,
          failureCode: "provider_throttled",
          retryAfterSeconds: fault.retryAfterSeconds,
          simulated: true,
        };
      case "permanent_rejection":
        return {
          kind: "permanent_rejection",
          providerName: this.providerName,
          failureCode: fault.invalidDestination ? "invalid_destination" : "permanent_rejection",
          simulated: true,
        };
      case "timeout_before_acceptance":
        if (fault.delayMs && fault.delayMs > 0) {
          await new Promise((resolve) => setTimeout(resolve, Math.min(fault.delayMs!, request.timeoutMs)));
        }
        return {
          kind: "retryable_rejection",
          providerName: this.providerName,
          failureCode: "timeout_before_acceptance",
          simulated: true,
        };
      case "timeout_after_possible_acceptance":
        if (fault.recordAccepted) {
          this.recordAcceptance(request);
        }
        if (fault.delayMs && fault.delayMs > 0) {
          await new Promise((resolve) => setTimeout(resolve, Math.min(fault.delayMs!, request.timeoutMs)));
        }
        return {
          kind: "ambiguous",
          providerName: this.providerName,
          failureCode: "timeout_unknown_acceptance",
          simulated: true,
        };
      case "unknown_network_error":
        if (fault.recordAccepted) {
          this.recordAcceptance(request);
        }
        return {
          kind: "ambiguous",
          providerName: this.providerName,
          failureCode: "unknown_acceptance",
          simulated: true,
        };
      case "crash_after_acceptance":
        this.recordAcceptance(request);
        if (fault.onCrash) await fault.onCrash();
        throw new SimulatedWorkerCrashError();
    }
  }

  async reconcile(_idempotencyKey: string): Promise<ProviderReconciliationResult> {
    void _idempotencyKey;
    return {
      kind: "unsupported",
      providerName: this.providerName,
      simulated: true,
    };
  }
}
