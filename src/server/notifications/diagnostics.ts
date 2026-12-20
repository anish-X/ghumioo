import "server-only";
import type { PoolClient } from "pg";
import { z } from "zod";
import {
  notificationChannels,
  notificationFailureCodes,
  notificationStates,
  notificationSuppressionReasons,
  presentNotificationJobStatus,
  type NotificationAttemptOutcome,
  type NotificationChannel,
  type NotificationFailureCode,
  type NotificationState,
  type NotificationSuppressionReason,
} from "@/features/notifications/contract";
import {
  FoundationError,
  requirePlatformAccess,
  requireUnconflictedOperator,
  withActor,
} from "@/server/auth/authorization";
import { transaction } from "@/server/database/connection";
import { assertNotificationWorkerAllowed, notificationPipelineKey } from "./ingestion";

export type NotificationDiagnosticsSnapshot = {
  checkedAt: Date;
  eligibleFrom: Date | null;
  pendingIntents: number;
  countsByState: Record<NotificationState, number>;
  dueRetryJobs: number;
  expiredClaimedLeases: number;
  expiredDispatchingLeases: number;
  oldestPendingAgeSeconds: number | null;
  suppressionByReason: Record<string, number>;
  terminalFailureByCode: Record<string, number>;
  channelSummary: Record<
    NotificationChannel,
    {
      total: number;
      accepted: number;
      suppressed: number;
      failedTerminal: number;
      ambiguous: number;
      avgDispatchDelayMs: number | null;
    }
  >;
  recentAmbiguousJobs: {
    id: string;
    opportunityId: string;
    organizationId: string;
    channel: NotificationChannel;
    attemptCount: number;
    lastFailureCode: NotificationFailureCode | null;
    correlationId: string;
    updatedAt: Date;
  }[];
  workers: {
    workerId: string;
    status: string;
    startedAt: Date;
    lastHeartbeatAt: Date;
    lastPassDurationMs: number | null;
    processedCount: number;
    acceptedCount: number;
    suppressedCount: number;
    retriedCount: number;
    failedCount: number;
    ambiguousCount: number;
  }[];
};

/**
 * Privacy-safe operational inspection snapshot.
 * Deliberately excludes all recipient emails, phone numbers, customer identities,
 * message bodies, and secrets.
 */
export async function readNotificationDiagnostics(options?: {
  env?: Readonly<Record<string, string | undefined>>;
}): Promise<NotificationDiagnosticsSnapshot> {
  assertNotificationWorkerAllowed(options?.env);

  return transaction(async (client) => {
    const { rows: [meta] } = await client.query<{
      checked_at: Date;
      eligible_from: Date | null;
      pending_intents: number;
      due_retry_jobs: number;
      expired_claimed: number;
      expired_dispatching: number;
      oldest_pending_age_seconds: number | null;
    }>(
      `SELECT clock_timestamp() AS checked_at,
              (SELECT eligible_from FROM supplier_notification_control WHERE pipeline_key = $1) AS eligible_from,
              (SELECT count(*)::int FROM supplier_notification_intent WHERE ingested_at IS NULL) AS pending_intents,
              (SELECT count(*)::int FROM supplier_notification_job
                WHERE state = 'RETRY_SCHEDULED' AND next_attempt_at <= clock_timestamp()) AS due_retry_jobs,
              (SELECT count(*)::int FROM supplier_notification_job
                WHERE state = 'CLAIMED' AND lease_expires_at <= clock_timestamp()) AS expired_claimed,
              (SELECT count(*)::int FROM supplier_notification_job
                WHERE state = 'DISPATCHING' AND lease_expires_at <= clock_timestamp()) AS expired_dispatching,
              (SELECT EXTRACT(EPOCH FROM (clock_timestamp() - min(created_at)))::float8
                 FROM supplier_notification_job
                WHERE state IN ('PENDING', 'RETRY_SCHEDULED')) AS oldest_pending_age_seconds`,
      [notificationPipelineKey],
    );

    const stateRows = await client.query<{ state: NotificationState; count: number }>(
      `SELECT state, count(*)::int AS count FROM supplier_notification_job GROUP BY state`,
    );
    const countsByState: Record<NotificationState, number> = {
      PENDING: 0,
      CLAIMED: 0,
      DISPATCHING: 0,
      RETRY_SCHEDULED: 0,
      PROVIDER_ACCEPTED: 0,
      SUPPRESSED: 0,
      FAILED_TERMINAL: 0,
      AMBIGUOUS: 0,
    };
    for (const row of stateRows.rows) {
      countsByState[row.state] = row.count;
    }

    const suppressionRows = await client.query<{ reason: NotificationSuppressionReason; count: number }>(
      `SELECT suppression_reason AS reason, count(*)::int AS count
         FROM supplier_notification_job
        WHERE state = 'SUPPRESSED' AND suppression_reason IS NOT NULL
        GROUP BY suppression_reason
        ORDER BY count DESC, reason`,
    );
    const suppressionByReason: Record<string, number> = {};
    for (const row of suppressionRows.rows) {
      suppressionByReason[row.reason] = row.count;
    }

    const failureRows = await client.query<{ code: NotificationFailureCode; count: number }>(
      `SELECT last_failure_code AS code, count(*)::int AS count
         FROM supplier_notification_job
        WHERE state = 'FAILED_TERMINAL' AND last_failure_code IS NOT NULL
        GROUP BY last_failure_code
        ORDER BY count DESC, code`,
    );
    const terminalFailureByCode: Record<string, number> = {};
    for (const row of failureRows.rows) {
      terminalFailureByCode[row.code] = row.count;
    }

    const channelRows = await client.query<{
      channel: NotificationChannel;
      total: number;
      accepted: number;
      suppressed: number;
      failed_terminal: number;
      ambiguous: number;
      avg_delay_ms: number | null;
    }>(
      `SELECT channel,
              count(*)::int AS total,
              count(*) FILTER (WHERE state = 'PROVIDER_ACCEPTED')::int AS accepted,
              count(*) FILTER (WHERE state = 'SUPPRESSED')::int AS suppressed,
              count(*) FILTER (WHERE state = 'FAILED_TERMINAL')::int AS failed_terminal,
              count(*) FILTER (WHERE state = 'AMBIGUOUS')::int AS ambiguous,
              avg(EXTRACT(EPOCH FROM (accepted_at - created_at)) * 1000)
                FILTER (WHERE accepted_at IS NOT NULL)::float8 AS avg_delay_ms
         FROM supplier_notification_job
        GROUP BY channel`,
    );
    const channelSummary: NotificationDiagnosticsSnapshot["channelSummary"] = {
      email: { total: 0, accepted: 0, suppressed: 0, failedTerminal: 0, ambiguous: 0, avgDispatchDelayMs: null },
      sms: { total: 0, accepted: 0, suppressed: 0, failedTerminal: 0, ambiguous: 0, avgDispatchDelayMs: null },
    };
    for (const row of channelRows.rows) {
      channelSummary[row.channel] = {
        total: row.total,
        accepted: row.accepted,
        suppressed: row.suppressed,
        failedTerminal: row.failed_terminal,
        ambiguous: row.ambiguous,
        avgDispatchDelayMs: row.avg_delay_ms !== null ? Math.round(row.avg_delay_ms) : null,
      };
    }

    const ambiguousRows = await client.query<{
      id: string;
      opportunity_id: string;
      organization_id: string;
      channel: NotificationChannel;
      attempt_count: number;
      last_failure_code: NotificationFailureCode | null;
      correlation_id: string;
      updated_at: Date;
    }>(
      `SELECT id, opportunity_id, organization_id, channel, attempt_count,
              last_failure_code, correlation_id, updated_at
         FROM supplier_notification_job
        WHERE state = 'AMBIGUOUS'
        ORDER BY updated_at DESC, id
        LIMIT 25`,
    );

    const workerRows = await client.query<{
      worker_id: string;
      status: string;
      started_at: Date;
      last_heartbeat_at: Date;
      last_pass_duration_ms: number | null;
      processed_count: string;
      accepted_count: string;
      suppressed_count: string;
      retried_count: string;
      failed_count: string;
      ambiguous_count: string;
    }>(
      `SELECT worker_id, status, started_at, last_heartbeat_at, last_pass_duration_ms,
              processed_count, accepted_count, suppressed_count, retried_count, failed_count, ambiguous_count
         FROM supplier_notification_worker_heartbeat
        ORDER BY last_heartbeat_at DESC
        LIMIT 20`,
    );

    return {
      checkedAt: meta!.checked_at,
      eligibleFrom: meta!.eligible_from,
      pendingIntents: meta!.pending_intents,
      countsByState,
      dueRetryJobs: meta!.due_retry_jobs,
      expiredClaimedLeases: meta!.expired_claimed,
      expiredDispatchingLeases: meta!.expired_dispatching,
      oldestPendingAgeSeconds:
        meta!.oldest_pending_age_seconds !== null ? Math.round(meta!.oldest_pending_age_seconds * 100) / 100 : null,
      suppressionByReason,
      terminalFailureByCode,
      channelSummary,
      recentAmbiguousJobs: ambiguousRows.rows.map((r) => ({
        id: r.id,
        opportunityId: r.opportunity_id,
        organizationId: r.organization_id,
        channel: r.channel,
        attemptCount: r.attempt_count,
        lastFailureCode: r.last_failure_code,
        correlationId: r.correlation_id,
        updatedAt: r.updated_at,
      })),
      workers: workerRows.rows.map((w) => ({
        workerId: w.worker_id,
        status: w.status,
        startedAt: w.started_at,
        lastHeartbeatAt: w.last_heartbeat_at,
        lastPassDurationMs: w.last_pass_duration_ms,
        processedCount: Number(w.processed_count),
        acceptedCount: Number(w.accepted_count),
        suppressedCount: Number(w.suppressed_count),
        retriedCount: Number(w.retried_count),
        failedCount: Number(w.failed_count),
        ambiguousCount: Number(w.ambiguous_count),
      })),
    };
  });
}

export type JobInspectionDetail = {
  id: string;
  opportunityId: string;
  organizationId: string;
  channel: NotificationChannel;
  purpose: string;
  matchPolicy: string;
  templateKey: string;
  state: NotificationState;
  processed: boolean;
  willRetry: boolean;
  uncertainOutcome: boolean;
  manualReviewRequired: boolean;
  attemptCount: number;
  maxAttempts: number;
  fencingToken: number;
  nextAttemptAt: Date;
  expiresAt: Date;
  providerName: string | null;
  providerRef: string | null;
  acceptedAt: Date | null;
  lastFailureCode: NotificationFailureCode | null;
  suppressionReason: NotificationSuppressionReason | null;
  terminalOutcome: string | null;
  terminalAt: Date | null;
  correlationId: string;
  idempotencyKey: string;
  createdAt: Date;
  updatedAt: Date;
  attempts: {
    attemptNumber: number;
    fencingToken: number;
    workerId: string;
    providerName: string;
    simulated: boolean;
    outcome: NotificationAttemptOutcome;
    failureCode: string | null;
    providerRef: string | null;
    retryAfterSeconds: number | null;
    durationMs: number | null;
    startedAt: Date;
    completedAt: Date | null;
  }[];
};

/**
 * Privacy-safe inspection for a single notification job or all jobs for an opportunity.
 * Answers: why created, which opportunity, processed?, why suppressed?, will retry?,
 * uncertain outcome?, manual review required? — without exposing raw contact PII.
 */
export async function inspectNotificationJobs(
  filter: { jobId?: string; opportunityId?: string },
  options?: { env?: Readonly<Record<string, string | undefined>> },
): Promise<JobInspectionDetail[]> {
  assertNotificationWorkerAllowed(options?.env);
  if (!filter.jobId && !filter.opportunityId) {
    throw new Error("Provide jobId or opportunityId for notification inspection.");
  }

  return transaction(async (client) => {
    const { rows } = await client.query<{
      id: string;
      opportunity_id: string;
      organization_id: string;
      channel: NotificationChannel;
      purpose: string;
      match_policy: string;
      template_key: string;
      state: NotificationState;
      attempt_count: number;
      max_attempts: number;
      fencing_token: number;
      next_attempt_at: Date;
      expires_at: Date;
      provider_name: string | null;
      provider_ref: string | null;
      accepted_at: Date | null;
      last_failure_code: NotificationFailureCode | null;
      suppression_reason: NotificationSuppressionReason | null;
      terminal_outcome: string | null;
      terminal_at: Date | null;
      correlation_id: string;
      idempotency_key: string;
      created_at: Date;
      updated_at: Date;
    }>(
      `SELECT id, opportunity_id, organization_id, channel, purpose, match_policy, template_key,
              state, attempt_count, max_attempts, fencing_token, next_attempt_at, expires_at,
              provider_name, provider_ref, accepted_at, last_failure_code, suppression_reason,
              terminal_outcome, terminal_at, correlation_id, idempotency_key, created_at, updated_at
         FROM supplier_notification_job
        WHERE ($1::uuid IS NULL OR id = $1)
          AND ($2::uuid IS NULL OR opportunity_id = $2)
        ORDER BY created_at, channel, id
        LIMIT 50`,
      [filter.jobId ?? null, filter.opportunityId ?? null],
    );

    const results: JobInspectionDetail[] = [];
    for (const row of rows) {
      const attemptRows = await client.query<{
        attempt_number: number;
        fencing_token: number;
        worker_id: string;
        provider_name: string;
        simulated: boolean;
        outcome: NotificationAttemptOutcome;
        failure_code: string | null;
        provider_ref: string | null;
        retry_after_seconds: number | null;
        duration_ms: number | null;
        started_at: Date;
        completed_at: Date | null;
      }>(
        `SELECT attempt_number, fencing_token, worker_id, provider_name, simulated,
                outcome, failure_code, provider_ref, retry_after_seconds, duration_ms,
                started_at, completed_at
           FROM supplier_notification_attempt
          WHERE job_id = $1
          ORDER BY started_at ASC, id ASC`,
        [row.id],
      );

      results.push({
        id: row.id,
        opportunityId: row.opportunity_id,
        organizationId: row.organization_id,
        channel: row.channel,
        purpose: row.purpose,
        matchPolicy: row.match_policy,
        templateKey: row.template_key,
        state: row.state,
        processed: row.state === "PROVIDER_ACCEPTED" || row.state === "SUPPRESSED" || row.state === "FAILED_TERMINAL",
        willRetry: row.state === "PENDING" || row.state === "RETRY_SCHEDULED",
        uncertainOutcome: row.state === "AMBIGUOUS",
        manualReviewRequired: row.state === "AMBIGUOUS",
        attemptCount: row.attempt_count,
        maxAttempts: row.max_attempts,
        fencingToken: row.fencing_token,
        nextAttemptAt: row.next_attempt_at,
        expiresAt: row.expires_at,
        providerName: row.provider_name,
        providerRef: row.provider_ref,
        acceptedAt: row.accepted_at,
        lastFailureCode: row.last_failure_code,
        suppressionReason: row.suppression_reason,
        terminalOutcome: row.terminal_outcome,
        terminalAt: row.terminal_at,
        correlationId: row.correlation_id,
        idempotencyKey: row.idempotency_key,
        createdAt: row.created_at,
        updatedAt: row.updated_at,
        attempts: attemptRows.rows.map((a) => ({
          attemptNumber: a.attempt_number,
          fencingToken: a.fencing_token,
          workerId: a.worker_id,
          providerName: a.provider_name,
          simulated: a.simulated,
          outcome: a.outcome,
          failureCode: a.failure_code,
          providerRef: a.provider_ref,
          retryAfterSeconds: a.retry_after_seconds,
          durationMs: a.duration_ms,
          startedAt: a.started_at,
          completedAt: a.completed_at,
        })),
      });
    }

    return results;
  });
}

export const notificationOperationsPath = "/operations/foundation/notifications";

export type NotificationOperatorCapabilities = {
  canInspect: boolean;
  canResolveAmbiguous: boolean;
};

export async function readNotificationOperatorCapabilities(
  client: PoolClient,
  userId: string,
): Promise<NotificationOperatorCapabilities | null> {
  const { rows: [row] } = await client.query<{
    auth_generation: number;
    can_inspect: boolean;
    can_resolve_ambiguous: boolean;
  }>(`SELECT auth_generation, can_inspect, can_resolve_ambiguous FROM lock_notification_operator($1)`, [userId]);
  if (!row) return null;
  return {
    canInspect: row.can_inspect,
    canResolveAmbiguous: row.can_resolve_ambiguous,
  };
}

export async function hasNotificationOperator(client: PoolClient, userId: string): Promise<boolean> {
  const caps = await readNotificationOperatorCapabilities(client, userId);
  return Boolean(caps?.canInspect);
}

const operatorJobFilterSchema = z.object({
  channel: z.enum(notificationChannels).optional(),
  state: z.enum(notificationStates).optional(),
  organizationId: z.uuid().optional(),
  opportunityId: z.uuid().optional(),
  sinceHours: z.coerce.number().int().min(1).max(720).optional(),
  reason: z.string().trim().min(1).max(80).optional(),
  providerName: z.enum(["simulated-resend", "simulated-sparrow-sms"]).optional(),
  deliveryMode: z.enum(["local_simulated"]).optional(),
  page: z.coerce.number().int().min(1).max(100).default(1),
  pageSize: z.coerce.number().int().min(1).max(50).default(20),
});

export type OperatorNotificationJobFilter = z.input<typeof operatorJobFilterSchema>;

export type OperatorNotificationJobRow = {
  id: string;
  opportunityId: string;
  organizationId: string;
  organizationName: string;
  channel: NotificationChannel;
  matchPolicy: string;
  templateKey: string;
  state: NotificationState;
  statusLabel: string;
  statusDetail: string;
  statusTone: "neutral" | "info" | "success" | "warning" | "danger";
  attemptCount: number;
  maxAttempts: number;
  fencingToken: number;
  providerName: string | null;
  providerRef: string | null;
  suppressionReason: NotificationSuppressionReason | null;
  lastFailureCode: NotificationFailureCode | null;
  deliveryMode: string;
  nextAttemptAt: Date;
  expiresAt: Date;
  acceptedAt: Date | null;
  terminalOutcome: string | null;
  terminalAt: Date | null;
  correlationId: string;
  createdAt: Date;
  updatedAt: Date;
};

export type OperatorNotificationDashboardView = {
  capabilities: NotificationOperatorCapabilities;
  localSimulationActive: boolean;
  realDeliveryAvailable: false;
  snapshot: NotificationDiagnosticsSnapshot;
  filters: z.output<typeof operatorJobFilterSchema>;
  jobs: OperatorNotificationJobRow[];
  totalMatchingJobs: number;
  totalPages: number;
  availableReasons: readonly string[];
};

const allSanitizedReasons: readonly string[] = [
  ...notificationSuppressionReasons,
  ...notificationFailureCodes,
];

/**
 * Authorized, privacy-safe platform operator dashboard for supplier notification operations.
 * Requires active platform admin, authenticator-app assurance, unconflicted operator check, and
 * least-privilege `notification_operator.can_inspect = true`.
 * Deliberately exposes ZERO raw destinations, OTPs, message bodies, or customer PII.
 */
export async function readOperatorNotificationDashboard(
  headers: Headers,
  rawFilter: OperatorNotificationJobFilter = {},
): Promise<OperatorNotificationDashboardView> {
  return withActor(headers, async (client, actor, assertSessionCurrent) => {
    await requirePlatformAccess(client, actor, { assurance: "current" });
    await requireUnconflictedOperator(client, actor);
    const capabilities = await readNotificationOperatorCapabilities(client, actor.id);
    if (!capabilities?.canInspect) {
      throw new FoundationError("forbidden", "Notification operations inspection capability is required.");
    }

    const parsed = operatorJobFilterSchema.safeParse(rawFilter);
    const filters = parsed.success
      ? parsed.data
      : { page: 1, pageSize: 20 };

    const safeReason =
      filters.reason && allSanitizedReasons.includes(filters.reason) ? filters.reason : undefined;

    let localSimulationActive = false;
    try {
      assertNotificationWorkerAllowed();
      localSimulationActive = true;
    } catch {
      localSimulationActive = false;
    }

    const { rows: [meta] } = await client.query<{
      checked_at: Date;
      eligible_from: Date | null;
      pending_intents: number;
      due_retry_jobs: number;
      expired_claimed: number;
      expired_dispatching: number;
      oldest_pending_age_seconds: number | null;
    }>(
      `SELECT clock_timestamp() AS checked_at,
              (SELECT eligible_from FROM supplier_notification_control WHERE pipeline_key = $1) AS eligible_from,
              (SELECT count(*)::int FROM supplier_notification_intent WHERE ingested_at IS NULL) AS pending_intents,
              (SELECT count(*)::int FROM supplier_notification_job
                WHERE state = 'RETRY_SCHEDULED' AND next_attempt_at <= clock_timestamp()) AS due_retry_jobs,
              (SELECT count(*)::int FROM supplier_notification_job
                WHERE state = 'CLAIMED' AND lease_expires_at <= clock_timestamp()) AS expired_claimed,
              (SELECT count(*)::int FROM supplier_notification_job
                WHERE state = 'DISPATCHING' AND lease_expires_at <= clock_timestamp()) AS expired_dispatching,
              (SELECT EXTRACT(EPOCH FROM (clock_timestamp() - min(created_at)))::float8
                 FROM supplier_notification_job
                WHERE state IN ('PENDING', 'RETRY_SCHEDULED')) AS oldest_pending_age_seconds`,
      [notificationPipelineKey],
    );

    const stateRows = await client.query<{ state: NotificationState; count: number }>(
      `SELECT state, count(*)::int AS count FROM supplier_notification_job GROUP BY state`,
    );
    const countsByState: Record<NotificationState, number> = {
      PENDING: 0,
      CLAIMED: 0,
      DISPATCHING: 0,
      RETRY_SCHEDULED: 0,
      PROVIDER_ACCEPTED: 0,
      SUPPRESSED: 0,
      FAILED_TERMINAL: 0,
      AMBIGUOUS: 0,
    };
    for (const row of stateRows.rows) countsByState[row.state] = row.count;

    const suppressionRows = await client.query<{ reason: NotificationSuppressionReason; count: number }>(
      `SELECT suppression_reason AS reason, count(*)::int AS count
         FROM supplier_notification_job
        WHERE state = 'SUPPRESSED' AND suppression_reason IS NOT NULL
        GROUP BY suppression_reason
        ORDER BY count DESC, reason
        LIMIT 25`,
    );
    const suppressionByReason: Record<string, number> = {};
    for (const row of suppressionRows.rows) suppressionByReason[row.reason] = row.count;

    const failureRows = await client.query<{ code: NotificationFailureCode; count: number }>(
      `SELECT last_failure_code AS code, count(*)::int AS count
         FROM supplier_notification_job
        WHERE state = 'FAILED_TERMINAL' AND last_failure_code IS NOT NULL
        GROUP BY last_failure_code
        ORDER BY count DESC, code
        LIMIT 25`,
    );
    const terminalFailureByCode: Record<string, number> = {};
    for (const row of failureRows.rows) terminalFailureByCode[row.code] = row.count;

    const channelRows = await client.query<{
      channel: NotificationChannel;
      total: number;
      accepted: number;
      suppressed: number;
      failed_terminal: number;
      ambiguous: number;
      avg_delay_ms: number | null;
    }>(
      `SELECT channel,
              count(*)::int AS total,
              count(*) FILTER (WHERE state = 'PROVIDER_ACCEPTED')::int AS accepted,
              count(*) FILTER (WHERE state = 'SUPPRESSED')::int AS suppressed,
              count(*) FILTER (WHERE state = 'FAILED_TERMINAL')::int AS failed_terminal,
              count(*) FILTER (WHERE state = 'AMBIGUOUS')::int AS ambiguous,
              avg(EXTRACT(EPOCH FROM (accepted_at - created_at)) * 1000)
                FILTER (WHERE accepted_at IS NOT NULL)::float8 AS avg_delay_ms
         FROM supplier_notification_job
        GROUP BY channel`,
    );
    const channelSummary: NotificationDiagnosticsSnapshot["channelSummary"] = {
      email: { total: 0, accepted: 0, suppressed: 0, failedTerminal: 0, ambiguous: 0, avgDispatchDelayMs: null },
      sms: { total: 0, accepted: 0, suppressed: 0, failedTerminal: 0, ambiguous: 0, avgDispatchDelayMs: null },
    };
    for (const row of channelRows.rows) {
      channelSummary[row.channel] = {
        total: row.total,
        accepted: row.accepted,
        suppressed: row.suppressed,
        failedTerminal: row.failed_terminal,
        ambiguous: row.ambiguous,
        avgDispatchDelayMs: row.avg_delay_ms !== null ? Math.round(row.avg_delay_ms) : null,
      };
    }

    const ambiguousRows = await client.query<{
      id: string;
      opportunity_id: string;
      organization_id: string;
      channel: NotificationChannel;
      attempt_count: number;
      last_failure_code: NotificationFailureCode | null;
      correlation_id: string;
      updated_at: Date;
    }>(
      `SELECT id, opportunity_id, organization_id, channel, attempt_count,
              last_failure_code, correlation_id, updated_at
         FROM supplier_notification_job
        WHERE state = 'AMBIGUOUS'
        ORDER BY updated_at DESC, id
        LIMIT 25`,
    );

    const workerRows = await client.query<{
      worker_id: string;
      status: string;
      started_at: Date;
      last_heartbeat_at: Date;
      last_pass_duration_ms: number | null;
      processed_count: string;
      accepted_count: string;
      suppressed_count: string;
      retried_count: string;
      failed_count: string;
      ambiguous_count: string;
    }>(
      `SELECT worker_id, status, started_at, last_heartbeat_at, last_pass_duration_ms,
              processed_count, accepted_count, suppressed_count, retried_count, failed_count, ambiguous_count
         FROM supplier_notification_worker_heartbeat
        ORDER BY last_heartbeat_at DESC
        LIMIT 20`,
    );

    const offset = (filters.page - 1) * filters.pageSize;
    const filterParams = [
      filters.channel ?? null,
      filters.state ?? null,
      filters.organizationId ?? null,
      filters.opportunityId ?? null,
      filters.sinceHours ?? null,
      safeReason ?? null,
      filters.providerName ?? null,
      filters.deliveryMode ?? null,
    ];

    const whereClause = `
      WHERE ($1::text IS NULL OR j.channel = $1)
        AND ($2::text IS NULL OR j.state = $2)
        AND ($3::uuid IS NULL OR j.organization_id = $3)
        AND ($4::uuid IS NULL OR j.opportunity_id = $4)
        AND ($5::int IS NULL OR j.created_at >= clock_timestamp() - make_interval(hours => $5))
        AND ($6::text IS NULL OR j.suppression_reason = $6 OR j.last_failure_code = $6)
        AND ($7::text IS NULL OR j.provider_name = $7)
        AND ($8::text IS NULL OR j.delivery_mode = $8)
    `;

    const { rows: [countRow] } = await client.query<{ total: number }>(
      `SELECT count(*)::int AS total FROM supplier_notification_job j ${whereClause}`,
      filterParams,
    );
    const totalMatchingJobs = countRow?.total ?? 0;
    const totalPages = Math.max(1, Math.ceil(totalMatchingJobs / filters.pageSize));

    const { rows: jobRows } = await client.query<{
      id: string;
      opportunity_id: string;
      organization_id: string;
      organization_name: string;
      channel: NotificationChannel;
      match_policy: string;
      template_key: string;
      state: NotificationState;
      attempt_count: number;
      max_attempts: number;
      fencing_token: number;
      provider_name: string | null;
      provider_ref: string | null;
      suppression_reason: NotificationSuppressionReason | null;
      last_failure_code: NotificationFailureCode | null;
      delivery_mode: string;
      next_attempt_at: Date;
      expires_at: Date;
      accepted_at: Date | null;
      terminal_outcome: string | null;
      terminal_at: Date | null;
      correlation_id: string;
      created_at: Date;
      updated_at: Date;
    }>(
      `SELECT j.id, j.opportunity_id, j.organization_id, o.display_name AS organization_name,
              j.channel, j.match_policy, j.template_key, j.state, j.attempt_count, j.max_attempts,
              j.fencing_token, j.provider_name, j.provider_ref, j.suppression_reason,
              j.last_failure_code, j.delivery_mode, j.next_attempt_at, j.expires_at,
              j.accepted_at, j.terminal_outcome, j.terminal_at, j.correlation_id,
              j.created_at, j.updated_at
         FROM supplier_notification_job j
         JOIN organization o ON o.id = j.organization_id
        ${whereClause}
        ORDER BY j.created_at DESC, j.id DESC
        LIMIT $9 OFFSET $10`,
      [...filterParams, filters.pageSize, offset],
    );

    const jobs: OperatorNotificationJobRow[] = jobRows.map((row) => {
      const presentation = presentNotificationJobStatus(row.state, row.delivery_mode);
      return {
        id: row.id,
        opportunityId: row.opportunity_id,
        organizationId: row.organization_id,
        organizationName: row.organization_name,
        channel: row.channel,
        matchPolicy: row.match_policy,
        templateKey: row.template_key,
        state: row.state,
        statusLabel: presentation.label,
        statusDetail: presentation.detail,
        statusTone: presentation.tone,
        attemptCount: row.attempt_count,
        maxAttempts: row.max_attempts,
        fencingToken: row.fencing_token,
        providerName: row.provider_name,
        providerRef: row.provider_ref,
        suppressionReason: row.suppression_reason,
        lastFailureCode: row.last_failure_code,
        deliveryMode: row.delivery_mode,
        nextAttemptAt: row.next_attempt_at,
        expiresAt: row.expires_at,
        acceptedAt: row.accepted_at,
        terminalOutcome: row.terminal_outcome,
        terminalAt: row.terminal_at,
        correlationId: row.correlation_id,
        createdAt: row.created_at,
        updatedAt: row.updated_at,
      };
    });

    await assertSessionCurrent();

    return {
      capabilities,
      localSimulationActive,
      realDeliveryAvailable: false,
      snapshot: {
        checkedAt: meta!.checked_at,
        eligibleFrom: meta!.eligible_from,
        pendingIntents: meta!.pending_intents,
        countsByState,
        dueRetryJobs: meta!.due_retry_jobs,
        expiredClaimedLeases: meta!.expired_claimed,
        expiredDispatchingLeases: meta!.expired_dispatching,
        oldestPendingAgeSeconds:
          meta!.oldest_pending_age_seconds !== null
            ? Math.round(meta!.oldest_pending_age_seconds * 100) / 100
            : null,
        suppressionByReason,
        terminalFailureByCode,
        channelSummary,
        recentAmbiguousJobs: ambiguousRows.rows.map((r) => ({
          id: r.id,
          opportunityId: r.opportunity_id,
          organizationId: r.organization_id,
          channel: r.channel,
          attemptCount: r.attempt_count,
          lastFailureCode: r.last_failure_code,
          correlationId: r.correlation_id,
          updatedAt: r.updated_at,
        })),
        workers: workerRows.rows.map((w) => ({
          workerId: w.worker_id,
          status: w.status,
          startedAt: w.started_at,
          lastHeartbeatAt: w.last_heartbeat_at,
          lastPassDurationMs: w.last_pass_duration_ms,
          processedCount: Number(w.processed_count),
          acceptedCount: Number(w.accepted_count),
          suppressedCount: Number(w.suppressed_count),
          retriedCount: Number(w.retried_count),
          failedCount: Number(w.failed_count),
          ambiguousCount: Number(w.ambiguous_count),
        })),
      },
      filters: { ...filters, reason: safeReason },
      jobs,
      totalMatchingJobs,
      totalPages,
      availableReasons: allSanitizedReasons,
    };
  });
}

export type OperatorNotificationJobDetailView = {
  capabilities: NotificationOperatorCapabilities;
  job: JobInspectionDetail & {
    organizationName: string;
    deliveryMode: string;
    statusLabel: string;
    statusDetail: string;
    statusTone: "neutral" | "info" | "success" | "warning" | "danger";
    canAbandonAmbiguous: boolean;
    canResendAmbiguousEmail: boolean;
  };
};

export async function readOperatorNotificationJobDetail(
  headers: Headers,
  rawJobId: string,
): Promise<OperatorNotificationJobDetailView> {
  return withActor(headers, async (client, actor, assertSessionCurrent) => {
    await requirePlatformAccess(client, actor, { assurance: "current" });
    await requireUnconflictedOperator(client, actor);
    const capabilities = await readNotificationOperatorCapabilities(client, actor.id);
    if (!capabilities?.canInspect) {
      throw new FoundationError("forbidden", "Notification operations inspection capability is required.");
    }

    const parsedId = z.uuid().safeParse(rawJobId);
    if (!parsedId.success) {
      throw new FoundationError("missing", "Notification job not found.");
    }

    const { rows: [row] } = await client.query<{
      id: string;
      opportunity_id: string;
      organization_id: string;
      organization_name: string;
      channel: NotificationChannel;
      purpose: string;
      match_policy: string;
      template_key: string;
      state: NotificationState;
      attempt_count: number;
      max_attempts: number;
      fencing_token: number;
      next_attempt_at: Date;
      expires_at: Date;
      provider_name: string | null;
      provider_ref: string | null;
      accepted_at: Date | null;
      last_failure_code: NotificationFailureCode | null;
      suppression_reason: NotificationSuppressionReason | null;
      terminal_outcome: string | null;
      terminal_at: Date | null;
      correlation_id: string;
      idempotency_key: string;
      delivery_mode: string;
      created_at: Date;
      updated_at: Date;
    }>(
      `SELECT j.id, j.opportunity_id, j.organization_id, o.display_name AS organization_name,
              j.channel, j.purpose, j.match_policy, j.template_key, j.state, j.attempt_count,
              j.max_attempts, j.fencing_token, j.next_attempt_at, j.expires_at, j.provider_name,
              j.provider_ref, j.accepted_at, j.last_failure_code, j.suppression_reason,
              j.terminal_outcome, j.terminal_at, j.correlation_id, j.idempotency_key,
              j.delivery_mode, j.created_at, j.updated_at
         FROM supplier_notification_job j
         JOIN organization o ON o.id = j.organization_id
        WHERE j.id = $1`,
      [parsedId.data],
    );
    if (!row) {
      throw new FoundationError("missing", "Notification job not found.");
    }

    const attemptRows = await client.query<{
      attempt_number: number;
      fencing_token: number;
      worker_id: string;
      provider_name: string;
      simulated: boolean;
      outcome: NotificationAttemptOutcome;
      failure_code: string | null;
      provider_ref: string | null;
      retry_after_seconds: number | null;
      duration_ms: number | null;
      started_at: Date;
      completed_at: Date | null;
    }>(
      `SELECT attempt_number, fencing_token, worker_id, provider_name, simulated,
              outcome, failure_code, provider_ref, retry_after_seconds, duration_ms,
              started_at, completed_at
         FROM supplier_notification_attempt
        WHERE job_id = $1
        ORDER BY started_at ASC, id ASC
        LIMIT 100`,
      [row.id],
    );

    const presentation = presentNotificationJobStatus(row.state, row.delivery_mode);
    const hasOpenDispatch = attemptRows.rows.some((a) => a.outcome === "DISPATCH_STARTED");

    await assertSessionCurrent();

    return {
      capabilities,
      job: {
        id: row.id,
        opportunityId: row.opportunity_id,
        organizationId: row.organization_id,
        organizationName: row.organization_name,
        channel: row.channel,
        purpose: row.purpose,
        matchPolicy: row.match_policy,
        templateKey: row.template_key,
        state: row.state,
        processed: row.state === "PROVIDER_ACCEPTED" || row.state === "SUPPRESSED" || row.state === "FAILED_TERMINAL",
        willRetry: row.state === "PENDING" || row.state === "RETRY_SCHEDULED",
        uncertainOutcome: row.state === "AMBIGUOUS",
        manualReviewRequired: row.state === "AMBIGUOUS",
        attemptCount: row.attempt_count,
        maxAttempts: row.max_attempts,
        fencingToken: row.fencing_token,
        nextAttemptAt: row.next_attempt_at,
        expiresAt: row.expires_at,
        providerName: row.provider_name,
        providerRef: row.provider_ref,
        acceptedAt: row.accepted_at,
        lastFailureCode: row.last_failure_code,
        suppressionReason: row.suppression_reason,
        terminalOutcome: row.terminal_outcome,
        terminalAt: row.terminal_at,
        correlationId: row.correlation_id,
        idempotencyKey: row.idempotency_key,
        deliveryMode: row.delivery_mode,
        statusLabel: presentation.label,
        statusDetail: presentation.detail,
        statusTone: presentation.tone,
        canAbandonAmbiguous: capabilities.canResolveAmbiguous && row.state === "AMBIGUOUS",
        canResendAmbiguousEmail:
          capabilities.canResolveAmbiguous &&
          row.state === "AMBIGUOUS" &&
          row.channel === "email" &&
          !hasOpenDispatch,
        createdAt: row.created_at,
        updatedAt: row.updated_at,
        attempts: attemptRows.rows.map((a) => ({
          attemptNumber: a.attempt_number,
          fencingToken: a.fencing_token,
          workerId: a.worker_id,
          providerName: a.provider_name,
          simulated: a.simulated,
          outcome: a.outcome,
          failureCode: a.failure_code,
          providerRef: a.provider_ref,
          retryAfterSeconds: a.retry_after_seconds,
          durationMs: a.duration_ms,
          startedAt: a.started_at,
          completedAt: a.completed_at,
        })),
      },
    };
  });
}
