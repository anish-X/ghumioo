import "server-only";
import { createHash } from "node:crypto";
import { isSyntheticTestEmail } from "@/features/notifications/policy";
import { assertPrivacySafeNotificationContent } from "@/features/notifications/templates";
import { database } from "@/server/database/connection";
import type {
  NotificationProviderAdapter,
  ProviderDispatchRequest,
  ProviderDispatchResult,
  ProviderReconciliationResult,
  SimulatedDeliveryRecord,
  SimulatedFaultMode,
} from "./contract";

export class SimulatedWorkerCrashError extends Error {
  constructor(message = "Simulated worker crash after provider acceptance before outcome persistence.") {
    super(message);
    this.name = "SimulatedWorkerCrashError";
  }
}

export type SimulatedLedgerLookupResult =
  | { status: "accepted"; record: SimulatedDeliveryRecord }
  | { status: "not_found"; authoritative: boolean }
  | { status: "unavailable" };

export interface SimulatedResendLedger {
  /**
   * Only a durable, shared provider-side ledger may authoritatively assert `not_found`.
   * Ephemeral process-local maps MUST return `authoritative: false` so state loss
   * across adapter recreation or worker restarts never triggers an unsafe resend.
   */
  readonly authoritative: boolean;
  recordAcceptance(
    request: ProviderDispatchRequest,
    providerRef: string,
    acceptedAt: Date,
  ): Promise<{ record: SimulatedDeliveryRecord; replay: boolean }>;
  lookup(idempotencyKey: string): Promise<SimulatedLedgerLookupResult>;
}

export class InMemorySimulatedResendLedger implements SimulatedResendLedger {
  readonly authoritative = false as const;
  private readonly records = new Map<string, SimulatedDeliveryRecord>();

  async recordAcceptance(
    request: ProviderDispatchRequest,
    providerRef: string,
    acceptedAt: Date,
  ): Promise<{ record: SimulatedDeliveryRecord; replay: boolean }> {
    const existing = this.records.get(request.idempotencyKey);
    if (existing) {
      existing.dispatchCount += 1;
      return { record: existing, replay: true };
    }
    const created: SimulatedDeliveryRecord = {
      idempotencyKey: request.idempotencyKey,
      notificationId: request.notificationId,
      correlationId: request.correlationId,
      providerRef,
      acceptedAt,
      dispatchCount: 1,
      contentPreviewLength: request.content.text.length,
      destinationKind: "synthetic_email",
    };
    this.records.set(request.idempotencyKey, created);
    return { record: created, replay: false };
  }

  async lookup(idempotencyKey: string): Promise<SimulatedLedgerLookupResult> {
    const existing = this.records.get(idempotencyKey);
    if (existing) {
      return { status: "accepted", record: existing };
    }
    // Process-local state loss cannot prove nonacceptance.
    return { status: "not_found", authoritative: false };
  }

  values(): readonly SimulatedDeliveryRecord[] {
    return [...this.records.values()];
  }

  get(idempotencyKey: string): SimulatedDeliveryRecord | undefined {
    return this.records.get(idempotencyKey);
  }
}

/**
 * Durable Stage 1 simulated provider idempotency ledger backed by isolated `*_test`
 * PostgreSQL (`supplier_notification_sim_ledger`).
 * Survives adapter recreation, worker termination/restart, concurrent worker processes,
 * and cross-process reconciliation while storing zero recipient/customer PII.
 */
export class PostgresSimulatedResendLedger implements SimulatedResendLedger {
  readonly authoritative = true as const;

  async recordAcceptance(
    request: ProviderDispatchRequest,
    providerRef: string,
    acceptedAt: Date,
  ): Promise<{ record: SimulatedDeliveryRecord; replay: boolean }> {
    const { rows: [row] } = await database().query<{
      idempotency_key: string;
      notification_id: string;
      correlation_id: string;
      provider_ref: string;
      dispatch_count: number;
      content_preview_length: number;
      accepted_at: Date;
    }>(
      `INSERT INTO supplier_notification_sim_ledger (
         provider_name, idempotency_key, notification_id, correlation_id,
         provider_ref, simulated, dispatch_count, content_preview_length, accepted_at, updated_at
       )
       VALUES ('simulated-resend', $1, $2, $3, $4, true, 1, $5, $6, clock_timestamp())
       ON CONFLICT (provider_name, idempotency_key)
       DO UPDATE SET dispatch_count = supplier_notification_sim_ledger.dispatch_count + 1,
                     updated_at = clock_timestamp()
       RETURNING idempotency_key, notification_id, correlation_id, provider_ref,
                 dispatch_count, content_preview_length, accepted_at`,
      [
        request.idempotencyKey,
        request.notificationId,
        request.correlationId,
        providerRef,
        request.content.text.length,
        acceptedAt,
      ],
    );
    const record: SimulatedDeliveryRecord = {
      idempotencyKey: row!.idempotency_key,
      notificationId: row!.notification_id,
      correlationId: row!.correlation_id,
      providerRef: row!.provider_ref,
      acceptedAt: row!.accepted_at,
      dispatchCount: row!.dispatch_count,
      contentPreviewLength: row!.content_preview_length,
      destinationKind: "synthetic_email",
    };
    return { record, replay: row!.dispatch_count > 1 };
  }

  async lookup(idempotencyKey: string): Promise<SimulatedLedgerLookupResult> {
    try {
      const { rows: [row] } = await database().query<{
        idempotency_key: string;
        notification_id: string;
        correlation_id: string;
        provider_ref: string;
        dispatch_count: number;
        content_preview_length: number;
        accepted_at: Date;
      }>(
        `SELECT idempotency_key, notification_id, correlation_id, provider_ref,
                dispatch_count, content_preview_length, accepted_at
           FROM supplier_notification_sim_ledger
          WHERE provider_name = 'simulated-resend'
            AND idempotency_key = $1`,
        [idempotencyKey],
      );
      if (row) {
        return {
          status: "accepted",
          record: {
            idempotencyKey: row.idempotency_key,
            notificationId: row.notification_id,
            correlationId: row.correlation_id,
            providerRef: row.provider_ref,
            acceptedAt: row.accepted_at,
            dispatchCount: row.dispatch_count,
            contentPreviewLength: row.content_preview_length,
            destinationKind: "synthetic_email",
          },
        };
      }
      return { status: "not_found", authoritative: true };
    } catch {
      return { status: "unavailable" };
    }
  }
}

export type SimulatedReconcileFault = "ok" | "unavailable";

export type SimulatedResendOptions = {
  defaultFault?: SimulatedFaultMode;
  faultSequence?: SimulatedFaultMode[];
  faultByIdempotencyKey?: Map<string, SimulatedFaultMode[]>;
  reconcileFaultSequence?: SimulatedReconcileFault[];
  /**
   * `"postgres"` (default): persists simulated provider acceptance in `supplier_notification_sim_ledger`
   * so reconciliation survives adapter recreation, worker restarts, and cross-process calls.
   * `"memory"`: process-local map only; missing entries return `{ kind: "unknown" }` (never `not_found`)
   * so loss of process-local state can never authorize an unsafe resend.
   */
  persistence?: "postgres" | "memory";
  ledger?: SimulatedResendLedger;
  now?: () => Date;
};

/**
 * Deterministic Stage 1 simulated Resend email adapter.
 * - Zero network requests; never loads or requires RESEND_API_KEY.
 * - Enforces synthetic test domains only (.test / .example / .invalid).
 * - Models Resend idempotency key deduplication and durable cross-process reconciliation.
 */
export class SimulatedResendEmailAdapter implements NotificationProviderAdapter {
  readonly providerName = "simulated-resend" as const;
  readonly channel = "email" as const;
  readonly simulated = true as const;
  readonly supportsIdempotencyReconciliation = true as const;

  private readonly localCache = new Map<string, SimulatedDeliveryRecord>();
  private readonly ledgerStore: SimulatedResendLedger;
  private readonly defaultFault: SimulatedFaultMode;
  private readonly faultSequence: SimulatedFaultMode[];
  private readonly faultByKey: Map<string, SimulatedFaultMode[]>;
  private readonly reconcileFaults: SimulatedReconcileFault[];
  private readonly now: () => Date;
  private callCount = 0;

  constructor(options: SimulatedResendOptions = {}) {
    this.defaultFault = options.defaultFault ?? { mode: "accept" };
    this.faultSequence = [...(options.faultSequence ?? [])];
    this.faultByKey = options.faultByIdempotencyKey ?? new Map();
    this.reconcileFaults = [...(options.reconcileFaultSequence ?? [])];
    this.now = options.now ?? (() => new Date());
    if (options.ledger) {
      this.ledgerStore = options.ledger;
    } else if (options.persistence === "memory") {
      this.ledgerStore = new InMemorySimulatedResendLedger();
    } else {
      this.ledgerStore = new PostgresSimulatedResendLedger();
    }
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

  enqueueReconcileFault(fault: SimulatedReconcileFault) {
    this.reconcileFaults.push(fault);
  }

  get totalCalls(): number {
    return this.callCount;
  }

  get acceptedRecords(): readonly SimulatedDeliveryRecord[] {
    return [...this.localCache.values()];
  }

  getRecord(idempotencyKey: string): SimulatedDeliveryRecord | undefined {
    return this.localCache.get(idempotencyKey);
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

  private stableRef(idempotencyKey: string): string {
    const suffix = createHash("sha256").update(`sim-resend:${idempotencyKey}`).digest("hex").slice(0, 16);
    return `sim-resend:${suffix}`;
  }

  private async recordAcceptance(request: ProviderDispatchRequest): Promise<{ ref: string; replay: boolean }> {
    const providerRef = this.stableRef(request.idempotencyKey);
    const { record, replay } = await this.ledgerStore.recordAcceptance(request, providerRef, this.now());
    this.localCache.set(request.idempotencyKey, record);
    return { ref: record.providerRef, replay };
  }

  async dispatch(request: ProviderDispatchRequest): Promise<ProviderDispatchResult> {
    this.callCount += 1;
    if (request.channel !== "email" || request.content.channel !== "email") {
      return {
        kind: "permanent_rejection",
        providerName: this.providerName,
        failureCode: "permanent_rejection",
        simulated: true,
      };
    }
    assertPrivacySafeNotificationContent(request.content);
    if (!isSyntheticTestEmail(request.destination)) {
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
        const { ref, replay } = await this.recordAcceptance(request);
        return {
          kind: "accepted",
          providerName: this.providerName,
          providerRef: ref,
          simulated: true,
          idempotentReplay: replay,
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
          await this.recordAcceptance(request);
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
          await this.recordAcceptance(request);
        }
        return {
          kind: "ambiguous",
          providerName: this.providerName,
          failureCode: "unknown_acceptance",
          simulated: true,
        };
      case "crash_after_acceptance":
        await this.recordAcceptance(request);
        if (fault.onCrash) await fault.onCrash();
        throw new SimulatedWorkerCrashError();
    }
  }

  async reconcile(idempotencyKey: string): Promise<ProviderReconciliationResult> {
    if (this.reconcileFaults.length > 0) {
      const next = this.reconcileFaults.shift()!;
      if (next === "unavailable") {
        return {
          kind: "unknown",
          providerName: this.providerName,
          simulated: true,
        };
      }
    }

    const result = await this.ledgerStore.lookup(idempotencyKey);
    if (result.status === "accepted") {
      this.localCache.set(idempotencyKey, result.record);
      return {
        kind: "accepted",
        providerName: this.providerName,
        providerRef: result.record.providerRef,
        simulated: true,
      };
    }
    if (result.status === "not_found" && result.authoritative) {
      return {
        kind: "not_found",
        providerName: this.providerName,
        simulated: true,
      };
    }
    // Missing process-local state or unavailable durable ledger MUST remain unknown
    // so the worker never treats state loss as authoritative proof of nonacceptance.
    return {
      kind: "unknown",
      providerName: this.providerName,
      simulated: true,
    };
  }
}
