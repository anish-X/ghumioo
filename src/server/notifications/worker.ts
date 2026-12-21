import "server-only";
import type { PoolClient } from "pg";
import { z } from "zod";
import type { RealWorldMatchingPolicy } from "@/features/geographic-matching/policy";
import type {
  NotificationAttemptOutcome,
  NotificationChannel,
  NotificationFailureCode,
  NotificationState,
  NotificationSuppressionReason,
  NotificationTemplateKey,
  SimulatedProviderName,
} from "@/features/notifications/contract";
import {
  buildNotificationWorkerConfig,
  computeRetryDecision,
  evaluateQuietHours,
  type NotificationWorkerConfig,
} from "@/features/notifications/policy";
import {
  assertPrivacySafeNotificationContent,
  renderSupplierNotificationContent,
} from "@/features/notifications/templates";
import {
  FoundationError,
  requirePlatformAccess,
  requireUnconflictedOperator,
  withActor,
} from "@/server/auth/authorization";
import { audit } from "@/server/database/audit";
import { transaction, UnknownCommitOutcomeError } from "@/server/database/connection";
import { foundationConfig } from "@/server/database/environment";
import { requireOpportunityOrigin } from "@/server/opportunities/policy";
import { parse } from "@/server/organizations/policy";
import type { NotificationAdapterRegistry } from "./adapters";
import { createStage1SimulatedAdapters } from "./adapters";
import type { ProviderDispatchResult } from "./adapters/contract";
import { SimulatedWorkerCrashError } from "./adapters/simulated-resend";
import {
  assertNotificationWorkerAllowed,
  ingestPendingNotificationIntents,
  reconcileCommittedOpportunities,
} from "./ingestion";
import { revalidateNotificationPreDispatch, type PreDispatchRevalidationResult } from "./revalidation";

export type ClaimedNotificationJob = {
  id: string;
  opportunityId: string;
  organizationId: string;
  recipientId: string;
  channel: NotificationChannel;
  matchPolicy: RealWorldMatchingPolicy;
  templateKey: NotificationTemplateKey;
  recipientGeneration: number;
  membershipGeneration: number;
  idempotencyKey: string;
  correlationId: string;
  attemptCount: number;
  maxAttempts: number;
  fencingToken: number;
  claimToken: string;
  expiresAt: Date;
};

export type LeaseRecoverySummary = {
  reclaimedPreDispatch: number;
  quarantinedDispatching: number;
};

/**
 * Recovers expired leases with strict crash safety:
 * - Expired `CLAIMED` leases never started dispatch -> safely returned to `PENDING`.
 * - Expired `DISPATCHING` leases may have reached the provider -> quarantined to `AMBIGUOUS`
 *   (never blindly resent).
 */
export async function recoverExpiredNotificationLeases(
  workerId: string,
  options?: { env?: Readonly<Record<string, string | undefined>> },
): Promise<LeaseRecoverySummary> {
  assertNotificationWorkerAllowed(options?.env);

  return transaction(async (client) => {
    const reclaimed = await client.query<{
      id: string;
      channel: NotificationChannel;
      attempt_count: number;
      fencing_token: number;
      idempotency_key: string;
      correlation_id: string;
    }>(
      `UPDATE supplier_notification_job
          SET state = 'PENDING',
              claim_token = NULL,
              claimed_by = NULL,
              claimed_at = NULL,
              lease_expires_at = NULL
        WHERE state = 'CLAIMED'
          AND delivery_mode = 'local_simulated'
          AND lease_expires_at <= clock_timestamp()
        RETURNING id, channel, attempt_count, fencing_token, idempotency_key, correlation_id`,
    );

    for (const row of reclaimed.rows) {
      await client.query(
        `INSERT INTO supplier_notification_attempt (
           job_id, attempt_number, fencing_token, worker_id, channel,
           provider_name, simulated, idempotency_key, correlation_id,
           outcome, failure_code, completed_at
         )
         VALUES ($1, $2, $3, $4, $5, 'policy-guard', true, $6, $7, 'CLAIM_EXPIRED_BEFORE_DISPATCH', NULL, clock_timestamp())`,
        [row.id, row.attempt_count, row.fencing_token, workerId, row.channel, row.idempotency_key, row.correlation_id],
      );
    }

    const quarantined = await client.query<{
      id: string;
      channel: NotificationChannel;
      attempt_count: number;
      fencing_token: number;
      idempotency_key: string;
      correlation_id: string;
    }>(
      `UPDATE supplier_notification_job
          SET state = 'AMBIGUOUS',
              last_failure_code = 'worker_crashed_during_dispatch',
              claim_token = NULL,
              claimed_by = NULL,
              claimed_at = NULL,
              lease_expires_at = NULL
        WHERE state = 'DISPATCHING'
          AND delivery_mode = 'local_simulated'
          AND lease_expires_at <= clock_timestamp()
        RETURNING id, channel, attempt_count, fencing_token, idempotency_key, correlation_id`,
    );

    for (const row of quarantined.rows) {
      const updated = await client.query(
        `UPDATE supplier_notification_attempt
            SET outcome = 'WORKER_CRASHED_DURING_DISPATCH',
                failure_code = 'worker_crashed_during_dispatch',
                completed_at = clock_timestamp()
          WHERE job_id = $1
            AND attempt_number = $2
            AND fencing_token = $3
            AND outcome = 'DISPATCH_STARTED'`,
        [row.id, row.attempt_count, row.fencing_token],
      );
      if (!updated.rowCount) {
        await client.query(
          `INSERT INTO supplier_notification_attempt (
             job_id, attempt_number, fencing_token, worker_id, channel,
             provider_name, simulated, idempotency_key, correlation_id,
             outcome, failure_code, completed_at
           )
           VALUES ($1, $2, $3, $4, $5, 'policy-guard', true, $6, $7,
                   'WORKER_CRASHED_DURING_DISPATCH', 'worker_crashed_during_dispatch', clock_timestamp())`,
          [row.id, row.attempt_count, row.fencing_token, workerId, row.channel, row.idempotency_key, row.correlation_id],
        );
      }
    }

    return {
      reclaimedPreDispatch: reclaimed.rowCount ?? 0,
      quarantinedDispatching: quarantined.rowCount ?? 0,
    };
  });
}

/**
 * Claims up to `batchSize` due notification jobs using `FOR UPDATE SKIP LOCKED`,
 * incrementing `fencing_token` and issuing a time-limited claim lease.
 */
export async function claimDueNotificationJobs(
  config: NotificationWorkerConfig,
  options?: { env?: Readonly<Record<string, string | undefined>> },
): Promise<ClaimedNotificationJob[]> {
  assertNotificationWorkerAllowed(options?.env);

  return transaction(async (client) => {
    const { rows } = await client.query<{
      id: string;
      opportunity_id: string;
      organization_id: string;
      recipient_id: string;
      channel: NotificationChannel;
      match_policy: RealWorldMatchingPolicy;
      template_key: NotificationTemplateKey;
      recipient_generation: number;
      membership_generation: number;
      idempotency_key: string;
      correlation_id: string;
      attempt_count: number;
      max_attempts: number;
      fencing_token: number;
      claim_token: string;
      expires_at: Date;
    }>(
      `WITH due AS (
         SELECT id
           FROM supplier_notification_job
          WHERE state IN ('PENDING', 'RETRY_SCHEDULED')
            AND delivery_mode = 'local_simulated'
            AND next_attempt_at <= clock_timestamp()
          ORDER BY next_attempt_at, created_at, id
          LIMIT $1
          FOR UPDATE SKIP LOCKED
       )
       UPDATE supplier_notification_job j
          SET state = 'CLAIMED',
              fencing_token = j.fencing_token + 1,
              claim_token = gen_random_uuid(),
              claimed_by = $2,
              claimed_at = clock_timestamp(),
              lease_expires_at = clock_timestamp() + make_interval(secs => $3)
         FROM due
        WHERE j.id = due.id
        RETURNING j.id, j.opportunity_id, j.organization_id, j.recipient_id,
                  j.channel, j.match_policy, j.template_key,
                  j.recipient_generation, j.membership_generation,
                  j.idempotency_key, j.correlation_id,
                  j.attempt_count, j.max_attempts, j.fencing_token,
                  j.claim_token, j.expires_at`,
      [config.batchSize, config.workerId, config.leaseSeconds],
    );

    return rows.map((row) => ({
      id: row.id,
      opportunityId: row.opportunity_id,
      organizationId: row.organization_id,
      recipientId: row.recipient_id,
      channel: row.channel,
      matchPolicy: row.match_policy,
      templateKey: row.template_key,
      recipientGeneration: row.recipient_generation,
      membershipGeneration: row.membership_generation,
      idempotencyKey: row.idempotency_key,
      correlationId: row.correlation_id,
      attemptCount: row.attempt_count,
      maxAttempts: row.max_attempts,
      fencingToken: row.fencing_token,
      claimToken: row.claim_token,
      expiresAt: row.expires_at,
    }));
  });
}

export type ProcessJobOutcome =
  | { outcome: "accepted"; jobId: string; providerRef: string }
  | { outcome: "suppressed"; jobId: string; reason: NotificationSuppressionReason }
  | { outcome: "deferred"; jobId: string; failureCode: "rate_limited" | "quiet_hours" }
  | { outcome: "retry_scheduled"; jobId: string; failureCode: NotificationFailureCode; nextAttemptAt: Date }
  | { outcome: "failed_terminal"; jobId: string; failureCode: NotificationFailureCode }
  | { outcome: "ambiguous"; jobId: string; failureCode: NotificationFailureCode }
  | { outcome: "fenced_out"; jobId: string };

type PreparedDispatch =
  | { kind: "fenced_out" }
  | { kind: "suppressed"; reason: NotificationSuppressionReason }
  | { kind: "deferred"; failureCode: "rate_limited" | "quiet_hours" }
  | {
      kind: "dispatch";
      attemptNumber: number;
      leaseRemainingMs: number;
      preparedMonotonicMs: number;
    };

// No caller-supplied recipient, opportunity or generation can substitute for
// the identity of the durable job, even when the caller holds its lease token.
async function lockNotificationJob(client: PoolClient, job: ClaimedNotificationJob, state: "CLAIMED" | "DISPATCHING") {
  const { rows: [locked] } = await client.query<{ attempt_count: number; max_attempts: number }>(
    `SELECT attempt_count, max_attempts FROM supplier_notification_job
      WHERE id=$1 AND claim_token=$2 AND fencing_token=$3 AND state=$4
        AND delivery_mode='local_simulated' AND lease_expires_at > clock_timestamp()
        AND (opportunity_id, organization_id, recipient_id, channel, match_policy, template_key,
             recipient_generation, membership_generation, idempotency_key, correlation_id)
          = ($5,$6,$7,$8,$9,$10,$11,$12,$13,$14)
      FOR UPDATE`,
    [job.id,job.claimToken,job.fencingToken,state,job.opportunityId,job.organizationId,job.recipientId,
      job.channel,job.matchPolicy,job.templateKey,job.recipientGeneration,job.membershipGeneration,job.idempotencyKey,job.correlationId],
  );
  return locked;
}

type Invocation =
  | Extract<ProcessJobOutcome, { outcome: "fenced_out" | "suppressed" | "deferred" }>
  | { outcome: "invoked"; completion: Promise<{ result: ProviderDispatchResult; durationMs: number }>; effectiveExpiresAt: Date };

/**
 * Executes a single claimed notification job using three short transactions:
 * 1. Pre-dispatch authorization revalidation + durable `DISPATCHING` / `DISPATCH_STARTED` commit.
 * 2. Revalidate under the same locks as preparation and initiate the simulated
 *    adapter while holding the request's shared lock. Release before awaiting its result.
 * 3. Fenced outcome persistence verifying `(id, claim_token, fencing_token, state = 'DISPATCHING')`.
 */
export async function processClaimedNotificationJob(
  job: ClaimedNotificationJob,
  config: NotificationWorkerConfig,
  adapters: NotificationAdapterRegistry,
  options?: {
    env?: Readonly<Record<string, string | undefined>>;
    now?: () => Date;
    random?: () => number;
    beforeInvokeAdapter?: () => Promise<void>;
    beforeProtectedInvocation?: () => Promise<void>;
    beforePersistOutcome?: () => Promise<void>;
  },
): Promise<ProcessJobOutcome> {
  assertNotificationWorkerAllowed(options?.env);
  const settings = foundationConfig();
  if (!settings) {
    throw new Error("Marketplace foundation configuration is unavailable.");
  }

  const adapter = job.channel === "email" ? adapters.email : adapters.sms;
  if (!adapter.simulated) {
    throw new Error("Stage 1 notification worker strictly requires simulated adapters.");
  }

  // Step 1: Short pre-dispatch transaction (verifies lease, runs 18-point revalidation,
  // and commits DISPATCHING + DISPATCH_STARTED before touching any adapter).
  const prepared: PreparedDispatch = await transaction(async (client) => {
    const locked = await lockNotificationJob(client, job, "CLAIMED");
    if (!locked) {
      return { kind: "fenced_out" };
    }

    const revalidation = await revalidateNotificationPreDispatch(
      client,
      {
        id: job.id,
        opportunityId: job.opportunityId,
        organizationId: job.organizationId,
        recipientId: job.recipientId,
        channel: job.channel,
        matchPolicy: job.matchPolicy,
        recipientGeneration: job.recipientGeneration,
        membershipGeneration: job.membershipGeneration,
      },
      config,
      { now: options?.now?.() },
    );

    if (revalidation.decision === "suppress") {
      await client.query(
        `UPDATE supplier_notification_job
            SET state = 'SUPPRESSED',
                suppression_reason = $4,
                terminal_outcome = 'SUPPRESSED',
                terminal_at = clock_timestamp(),
                claim_token = NULL,
                claimed_by = NULL,
                claimed_at = NULL,
                lease_expires_at = NULL
          WHERE id = $1 AND claim_token = $2 AND fencing_token = $3 AND state = 'CLAIMED'`,
        [job.id, job.claimToken, job.fencingToken, revalidation.reason],
      );
      await client.query(
        `INSERT INTO supplier_notification_attempt (
           job_id, attempt_number, fencing_token, worker_id, channel,
           provider_name, simulated, idempotency_key, correlation_id,
           outcome, failure_code, completed_at
         )
         VALUES ($1, $2, $3, $4, $5, 'policy-guard', true, $6, $7, 'SUPPRESSED', $8, clock_timestamp())`,
        [
          job.id,
          locked.attempt_count,
          job.fencingToken,
          config.workerId,
          job.channel,
          job.idempotencyKey,
          job.correlationId,
          revalidation.reason,
        ],
      );
      return { kind: "suppressed", reason: revalidation.reason };
    }

    if (revalidation.decision === "defer") {
      await client.query(
        `UPDATE supplier_notification_job
            SET state = 'RETRY_SCHEDULED',
                last_failure_code = $4,
                next_attempt_at = $5,
                claim_token = NULL,
                claimed_by = NULL,
                claimed_at = NULL,
                lease_expires_at = NULL
          WHERE id = $1 AND claim_token = $2 AND fencing_token = $3 AND state = 'CLAIMED'`,
        [job.id, job.claimToken, job.fencingToken, revalidation.failureCode, revalidation.nextAttemptAt],
      );
      await client.query(
        `INSERT INTO supplier_notification_attempt (
           job_id, attempt_number, fencing_token, worker_id, channel,
           provider_name, simulated, idempotency_key, correlation_id,
           outcome, failure_code, completed_at
         )
         VALUES ($1, $2, $3, $4, $5, 'policy-guard', true, $6, $7, 'DEFERRED', $8, clock_timestamp())`,
        [
          job.id,
          locked.attempt_count,
          job.fencingToken,
          config.workerId,
          job.channel,
          job.idempotencyKey,
          job.correlationId,
          revalidation.failureCode,
        ],
      );
      return { kind: "deferred", failureCode: revalidation.failureCode };
    }

    if (locked.attempt_count >= locked.max_attempts) {
      await client.query(
        `UPDATE supplier_notification_job
            SET state = 'FAILED_TERMINAL',
                last_failure_code = 'max_attempts_exceeded',
                terminal_outcome = 'FAILED_TERMINAL',
                terminal_at = clock_timestamp(),
                claim_token = NULL,
                claimed_by = NULL,
                claimed_at = NULL,
                lease_expires_at = NULL
          WHERE id = $1 AND claim_token = $2 AND fencing_token = $3 AND state = 'CLAIMED'`,
        [job.id, job.claimToken, job.fencingToken],
      );
      return { kind: "fenced_out" };
    }

    const nextAttemptNumber = locked.attempt_count + 1;
    const dispatchLeaseSeconds = Math.max(config.leaseSeconds, Math.ceil(config.providerTimeoutMs / 1000) + 15);
    const preparedMonotonicMs = performance.now();

    const { rows: [leaseRow] } = await client.query<{ remaining_ms: number }>(
      `UPDATE supplier_notification_job
          SET state = 'DISPATCHING',
              attempt_count = $4,
              provider_name = $5,
              last_dispatch_started_at = clock_timestamp(),
              lease_expires_at = clock_timestamp() + make_interval(secs => $6)
        WHERE id = $1 AND claim_token = $2 AND fencing_token = $3 AND state = 'CLAIMED' AND delivery_mode = 'local_simulated'
        RETURNING (EXTRACT(EPOCH FROM (lease_expires_at - clock_timestamp())) * 1000)::int AS remaining_ms`,
      [job.id, job.claimToken, job.fencingToken, nextAttemptNumber, adapter.providerName, dispatchLeaseSeconds],
    );

    await client.query(
      `INSERT INTO supplier_notification_attempt (
         job_id, attempt_number, fencing_token, worker_id, channel,
         provider_name, simulated, idempotency_key, correlation_id, outcome
       )
       VALUES ($1, $2, $3, $4, $5, $6, true, $7, $8, 'DISPATCH_STARTED')`,
      [
        job.id,
        nextAttemptNumber,
        job.fencingToken,
        config.workerId,
        job.channel,
        adapter.providerName,
        job.idempotencyKey,
        job.correlationId,
      ],
    );

    return {
      kind: "dispatch",
      attemptNumber: nextAttemptNumber,
      leaseRemainingMs: Math.max(0, leaseRow?.remaining_ms ?? dispatchLeaseSeconds * 1000),
      preparedMonotonicMs,
    };
  });

  if (prepared.kind === "fenced_out") return { outcome: "fenced_out", jobId: job.id };
  if (prepared.kind === "suppressed") return { outcome: "suppressed", jobId: job.id, reason: prepared.reason };
  if (prepared.kind === "deferred") return { outcome: "deferred", jobId: job.id, failureCode: prepared.failureCode };
  const attemptNumber = prepared.attemptNumber;

  // Step 2: Render before acquiring locks. The committed preparation remains
  // durable even if authorization fails, the process dies, or COMMIT is uncertain.
  const content = renderSupplierNotificationContent({
    channel: job.channel,
    templateKey: job.templateKey,
    appOrigin: settings.origin,
    organizationId: job.organizationId,
    opportunityId: job.opportunityId,
  });
  assertPrivacySafeNotificationContent(content);
  if (options?.beforeInvokeAdapter) await options.beforeInvokeAdapter();
  assertNotificationWorkerAllowed(options?.env);

  const localLeaseDeadline = prepared.preparedMonotonicMs + prepared.leaseRemainingMs;
  if (performance.now() >= localLeaseDeadline) return { outcome: "fenced_out", jobId: job.id };
  // Leave margin before the database's transaction/idle timeout, including any
  // pool wait or scheduler pause. On supported PG versions also bound the whole
  // transaction server-side. Older PG versions retain per-statement/lock bounds.
  const invocationDeadline = performance.now() + 3_000;
  const invocation = await transaction<Invocation>(async (client, assertConnectionCurrent) => {
    await client.query(`SET LOCAL lock_timeout='1s'; SET LOCAL statement_timeout='2s';
      SET LOCAL idle_in_transaction_session_timeout='5s'`);
    await client.query(`SELECT set_config('transaction_timeout','5s',true)
      WHERE current_setting('server_version_num')::integer >= 170000`);
    const locked = await lockNotificationJob(client, job, "DISPATCHING");
    if (!locked || locked.attempt_count !== attemptNumber) return { outcome: "fenced_out", jobId: job.id };

    async function deny(decision: Exclude<PreDispatchRevalidationResult, { decision: "allow" }>): Promise<Invocation> {
      if (decision.decision === "suppress") {
        await client.query(
          `UPDATE supplier_notification_job SET state='SUPPRESSED', suppression_reason=$4,
             terminal_outcome='SUPPRESSED', terminal_at=clock_timestamp(),
             claim_token=NULL, claimed_by=NULL, claimed_at=NULL, lease_expires_at=NULL
           WHERE id=$1 AND claim_token=$2 AND fencing_token=$3 AND state='DISPATCHING'`,
          [job.id,job.claimToken,job.fencingToken,decision.reason],
        );
      } else {
        await client.query(
          `UPDATE supplier_notification_job SET state='RETRY_SCHEDULED', last_failure_code=$4, next_attempt_at=$5,
             claim_token=NULL, claimed_by=NULL, claimed_at=NULL, lease_expires_at=NULL
           WHERE id=$1 AND claim_token=$2 AND fencing_token=$3 AND state='DISPATCHING'`,
          [job.id,job.claimToken,job.fencingToken,decision.failureCode,decision.nextAttemptAt],
        );
      }
      await client.query(
        `UPDATE supplier_notification_attempt SET outcome=$4, failure_code=$5, completed_at=clock_timestamp()
         WHERE job_id=$1 AND attempt_number=$2 AND fencing_token=$3 AND outcome='DISPATCH_STARTED'`,
        [job.id,attemptNumber,job.fencingToken,
          decision.decision === "suppress" ? "SUPPRESSED" : "DEFERRED",
          decision.decision === "suppress" ? decision.reason : decision.failureCode],
      );
      return decision.decision === "suppress"
        ? { outcome: "suppressed", jobId: job.id, reason: decision.reason }
        : { outcome: "deferred", jobId: job.id, failureCode: decision.failureCode };
    }

    // Reuse every existing opportunity, consent, recipient and preference check.
    // Locks are held in job -> organization -> request -> owner/grant/consent ->
    // recipient order. Withdrawal takes the conflicting request lock first.
    const eligibility = await revalidateNotificationPreDispatch(client, job, config, {
      now: options?.now?.(), rateLimitReserved: true,
    });
    if (eligibility.decision !== "allow") return deny(eligibility);

    const leaseCheckedAt = performance.now();
    const { rows: [ownership] } = await client.query<{
      remaining_ms: number; eligibility_ms: number; now: Date; policy_open: boolean;
    }>(
      `SELECT floor(EXTRACT(EPOCH FROM (j.lease_expires_at-clock_timestamp()))*1000)::float8 AS remaining_ms,
              floor(EXTRACT(EPOCH FROM (LEAST(j.expires_at,$5::timestamptz)-clock_timestamp()))*1000)::float8 AS eligibility_ms,
              clock_timestamp() AS now,
              EXISTS (SELECT 1 FROM supplier_notification_control c JOIN supplier_opportunity g ON g.id=j.opportunity_id
                WHERE c.pipeline_key='real_world_supplier_opportunity_v1' AND c.delivery_mode='local_simulated'
                  AND g.created_at>=c.eligible_from) AS policy_open
         FROM supplier_notification_job j
        WHERE j.id=$1 AND j.claim_token=$2 AND j.fencing_token=$3 AND j.state='DISPATCHING'
          AND j.attempt_count=$4 AND j.delivery_mode='local_simulated'
          AND EXISTS (SELECT 1 FROM supplier_notification_attempt a
            WHERE a.job_id=j.id AND a.attempt_number=$4 AND a.fencing_token=$3 AND a.outcome='DISPATCH_STARTED'
              AND a.worker_id=$6 AND a.provider_name=$7 AND a.channel=j.channel
              AND a.idempotency_key=j.idempotency_key AND a.correlation_id=j.correlation_id)`,
      [job.id,job.claimToken,job.fencingToken,attemptNumber,eligibility.effectiveExpiresAt,config.workerId,adapter.providerName],
    );
    if (!ownership) return { outcome: "fenced_out", jobId: job.id };
    // Test synchronization occurs while the actual authorization locks are held.
    if (options?.beforeProtectedInvocation) await options.beforeProtectedInvocation();
    assertConnectionCurrent();
    const nowMonotonic = performance.now();
    const queryElapsedMs = nowMonotonic - leaseCheckedAt;
    const remainingMs = Math.floor(Math.min(localLeaseDeadline-nowMonotonic, ownership.remaining_ms-queryElapsedMs));
    if (remainingMs <= 0 || nowMonotonic >= invocationDeadline) return { outcome: "fenced_out", jobId: job.id };
    if (!ownership.policy_open) return deny({ decision: "suppress", reason: "policy_closed" });
    if (ownership.eligibility_ms <= queryElapsedMs) return deny({ decision: "suppress", reason: "opportunity_expired" });
    const quiet = evaluateQuietHours(options?.now?.() ?? new Date(ownership.now.getTime()+Math.ceil(queryElapsedMs)), config.quietHours, job.channel);
    if (quiet.deferred) return deny(quiet.resumeAt >= eligibility.effectiveExpiresAt
      ? { decision: "suppress", reason: "opportunity_expired" }
      : { decision: "defer", failureCode: "quiet_hours", nextAttemptAt: quiet.resumeAt });
    assertNotificationWorkerAllowed(options?.env);
    assertConnectionCurrent();

    // Cross the adapter invocation boundary synchronously while the authorization
    // transaction is live. Return its promise inside an object: transaction() must
    // commit and release all locks without adopting the provider's pending promise.
    const startedMs = performance.now();
    const completion = (async () => {
      let result: ProviderDispatchResult;
      try {
        result = await adapter.dispatch({
          notificationId: job.id, idempotencyKey: job.idempotencyKey,
          channel: job.channel, destination: eligibility.destination, content,
          correlationId: job.correlationId, timeoutMs: Math.min(config.providerTimeoutMs, remainingMs),
        });
      } catch (error) {
        if (error instanceof SimulatedWorkerCrashError) throw error;
        result = { kind: "ambiguous", providerName: adapter.providerName, failureCode: "unknown_acceptance", simulated: true };
      }
      return { result, durationMs: Math.max(0, Math.round(performance.now()-startedMs)) };
    })();
    // If the authorization transaction loses its connection after invocation,
    // its already committed DISPATCH_STARTED attempt is recovered as ambiguous.
    // Observe an early rejection even if the transaction itself rejects first.
    void completion.catch(() => {});
    return { outcome: "invoked", completion, effectiveExpiresAt: eligibility.effectiveExpiresAt };
  });
  if (invocation.outcome !== "invoked") return invocation;
  const { result: dispatchResult, durationMs } = await invocation.completion;

  if (options?.beforePersistOutcome) {
    await options.beforePersistOutcome();
  }

  // Step 3: Short fenced outcome persistence transaction.
  // Stale workers whose lease was stolen/expired will match 0 rows and cannot overwrite newer outcomes.
  return transaction(async (client) => {
    const { rows: [current] } = await client.query<{
      state: NotificationState;
      attempt_count: number;
      max_attempts: number;
      now: Date;
    }>(
      `SELECT state, attempt_count, max_attempts, clock_timestamp() AS now
         FROM supplier_notification_job
        WHERE id = $1
          AND claim_token = $2
          AND fencing_token = $3
          AND state = 'DISPATCHING'
          AND delivery_mode = 'local_simulated'
        FOR UPDATE`,
      [job.id, job.claimToken, job.fencingToken],
    );

    if (!current) {
      return { outcome: "fenced_out", jobId: job.id };
    }

    const now = options?.now?.() ?? current.now;

    const finalizeAttempt = (
      outcome: NotificationAttemptOutcome,
      failureCode: NotificationFailureCode | null,
      providerRef: string | null,
      retryAfterSeconds: number | null,
    ) =>
      client.query(
        `UPDATE supplier_notification_attempt
            SET outcome = $4,
                failure_code = $5,
                provider_ref = $6,
                retry_after_seconds = $7,
                duration_ms = $8,
                completed_at = clock_timestamp()
          WHERE job_id = $1
            AND attempt_number = $2
            AND fencing_token = $3
            AND outcome = 'DISPATCH_STARTED'`,
        [job.id, prepared.attemptNumber, job.fencingToken, outcome, failureCode, providerRef, retryAfterSeconds, durationMs],
      );

    if (dispatchResult.kind === "accepted") {
      await client.query(
        `UPDATE supplier_notification_job
            SET state = 'PROVIDER_ACCEPTED',
                provider_ref = $4,
                accepted_at = clock_timestamp(),
                last_failure_code = NULL,
                terminal_outcome = 'PROVIDER_ACCEPTED',
                terminal_at = clock_timestamp(),
                claim_token = NULL,
                claimed_by = NULL,
                claimed_at = NULL,
                lease_expires_at = NULL
          WHERE id = $1 AND claim_token = $2 AND fencing_token = $3 AND state = 'DISPATCHING'`,
        [job.id, job.claimToken, job.fencingToken, dispatchResult.providerRef],
      );
      await finalizeAttempt("PROVIDER_ACCEPTED", null, dispatchResult.providerRef, null);
      return { outcome: "accepted", jobId: job.id, providerRef: dispatchResult.providerRef };
    }

    if (dispatchResult.kind === "permanent_rejection") {
      await client.query(
        `UPDATE supplier_notification_job
            SET state = 'FAILED_TERMINAL',
                last_failure_code = $4,
                terminal_outcome = 'FAILED_TERMINAL',
                terminal_at = clock_timestamp(),
                claim_token = NULL,
                claimed_by = NULL,
                claimed_at = NULL,
                lease_expires_at = NULL
          WHERE id = $1 AND claim_token = $2 AND fencing_token = $3 AND state = 'DISPATCHING'`,
        [job.id, job.claimToken, job.fencingToken, dispatchResult.failureCode],
      );
      await finalizeAttempt("PERMANENT_REJECTION", dispatchResult.failureCode, null, null);
      return { outcome: "failed_terminal", jobId: job.id, failureCode: dispatchResult.failureCode };
    }

    if (dispatchResult.kind === "ambiguous") {
      await client.query(
        `UPDATE supplier_notification_job
            SET state = 'AMBIGUOUS',
                last_failure_code = $4,
                claim_token = NULL,
                claimed_by = NULL,
                claimed_at = NULL,
                lease_expires_at = NULL
          WHERE id = $1 AND claim_token = $2 AND fencing_token = $3 AND state = 'DISPATCHING'`,
        [job.id, job.claimToken, job.fencingToken, dispatchResult.failureCode],
      );
      await finalizeAttempt("AMBIGUOUS", dispatchResult.failureCode, null, null);
      return { outcome: "ambiguous", jobId: job.id, failureCode: dispatchResult.failureCode };
    }

    // Retryable rejection or explicit provider throttling.
    const retryAfter = dispatchResult.kind === "throttled" ? dispatchResult.retryAfterSeconds : dispatchResult.retryAfterSeconds;
    const retryDecision = computeRetryDecision({
      attemptCount: current.attempt_count,
      maxAttempts: current.max_attempts,
      initialDelaySeconds: config.initialRetryDelaySeconds,
      maxDelaySeconds: config.maxRetryDelaySeconds,
      retryAfterSeconds: retryAfter,
      now,
      opportunityExpiresAt: invocation.effectiveExpiresAt,
      random: options?.random,
    });

    const attemptOutcome: NotificationAttemptOutcome =
      dispatchResult.kind === "throttled" ? "THROTTLED" : "RETRYABLE_REJECTION";

    if (retryDecision.kind === "terminal") {
      await client.query(
        `UPDATE supplier_notification_job
            SET state = 'FAILED_TERMINAL',
                last_failure_code = $4,
                terminal_outcome = 'FAILED_TERMINAL',
                terminal_at = clock_timestamp(),
                claim_token = NULL,
                claimed_by = NULL,
                claimed_at = NULL,
                lease_expires_at = NULL
          WHERE id = $1 AND claim_token = $2 AND fencing_token = $3 AND state = 'DISPATCHING'`,
        [job.id, job.claimToken, job.fencingToken, retryDecision.failureCode],
      );
      await finalizeAttempt(attemptOutcome, retryDecision.failureCode, null, retryAfter ?? null);
      return { outcome: "failed_terminal", jobId: job.id, failureCode: retryDecision.failureCode };
    }

    await client.query(
      `UPDATE supplier_notification_job
          SET state = 'RETRY_SCHEDULED',
              last_failure_code = $4,
              next_attempt_at = $5,
              claim_token = NULL,
              claimed_by = NULL,
              claimed_at = NULL,
              lease_expires_at = NULL
        WHERE id = $1 AND claim_token = $2 AND fencing_token = $3 AND state = 'DISPATCHING'`,
      [job.id, job.claimToken, job.fencingToken, dispatchResult.failureCode, retryDecision.nextAttemptAt],
    );
    await finalizeAttempt(attemptOutcome, dispatchResult.failureCode, null, retryAfter ?? null);
    return {
      outcome: "retry_scheduled",
      jobId: job.id,
      failureCode: dispatchResult.failureCode,
      nextAttemptAt: retryDecision.nextAttemptAt,
    };
  });
}

async function runWithBoundedConcurrency<T, R>(
  items: readonly T[],
  concurrency: number,
  worker: (item: T) => Promise<R>,
): Promise<PromiseSettledResult<R>[]> {
  const results: PromiseSettledResult<R>[] = new Array(items.length);
  let cursor = 0;

  async function next() {
    while (cursor < items.length) {
      const idx = cursor++;
      try {
        const value = await worker(items[idx]!);
        results[idx] = { status: "fulfilled", value };
      } catch (reason) {
        results[idx] = { status: "rejected", reason };
      }
    }
  }

  const runners = Array.from({ length: Math.min(Math.max(1, concurrency), items.length) }, () => next());
  await Promise.all(runners);
  return results;
}

export type WorkerPassSummary = {
  workerId: string;
  reconciledIntents: number;
  intentsProcessed: number;
  jobsCreated: number;
  duplicatesAvoided: number;
  reclaimedPreDispatch: number;
  quarantinedDispatching: number;
  claimed: number;
  accepted: number;
  suppressed: number;
  deferred: number;
  retried: number;
  failedTerminal: number;
  ambiguous: number;
  fencedOut: number;
  crashed: number;
  durationMs: number;
};

async function recordWorkerHeartbeat(
  workerId: string,
  status: "running" | "idle" | "stopping" | "stopped",
  counts?: {
    durationMs: number;
    processed: number;
    accepted: number;
    suppressed: number;
    retried: number;
    failed: number;
    ambiguous: number;
  },
) {
  await transaction(async (client) => {
    await client.query(
      `INSERT INTO supplier_notification_worker_heartbeat (
         worker_id, status, last_heartbeat_at, last_pass_duration_ms,
         processed_count, accepted_count, suppressed_count, retried_count, failed_count, ambiguous_count
       )
       VALUES ($1, $2, clock_timestamp(), $3, $4, $5, $6, $7, $8, $9)
       ON CONFLICT (worker_id)
       DO UPDATE SET status = EXCLUDED.status,
                     last_heartbeat_at = clock_timestamp(),
                     last_pass_duration_ms = COALESCE(EXCLUDED.last_pass_duration_ms, supplier_notification_worker_heartbeat.last_pass_duration_ms),
                     processed_count = supplier_notification_worker_heartbeat.processed_count + EXCLUDED.processed_count,
                     accepted_count = supplier_notification_worker_heartbeat.accepted_count + EXCLUDED.accepted_count,
                     suppressed_count = supplier_notification_worker_heartbeat.suppressed_count + EXCLUDED.suppressed_count,
                     retried_count = supplier_notification_worker_heartbeat.retried_count + EXCLUDED.retried_count,
                     failed_count = supplier_notification_worker_heartbeat.failed_count + EXCLUDED.failed_count,
                     ambiguous_count = supplier_notification_worker_heartbeat.ambiguous_count + EXCLUDED.ambiguous_count`,
      [
        workerId,
        status,
        counts?.durationMs ?? null,
        counts?.processed ?? 0,
        counts?.accepted ?? 0,
        counts?.suppressed ?? 0,
        counts?.retried ?? 0,
        counts?.failed ?? 0,
        counts?.ambiguous ?? 0,
      ],
    );
  });
}

/**
 * Executes one bounded pass of the asynchronous notification worker:
 * 1. Reconcile committed opportunities >= `eligible_from`
 * 2. Ingest pending intents into deduplicated `(opportunity, recipient, channel)` jobs
 * 3. Recover expired pre-dispatch leases (`PENDING`) and quarantine expired `DISPATCHING` leases (`AMBIGUOUS`)
 * 4. Claim up to `batchSize` due jobs with `FOR UPDATE SKIP LOCKED`
 * 5. Process claimed jobs with bounded `concurrency`
 * 6. Update privacy-safe worker heartbeat metrics
 */
export async function runNotificationWorkerPass(options?: {
  config?: Partial<NotificationWorkerConfig>;
  adapters?: NotificationAdapterRegistry;
  env?: Readonly<Record<string, string | undefined>>;
  now?: () => Date;
  random?: () => number;
  skipReconcile?: boolean;
  skipIngest?: boolean;
  skipHeartbeat?: boolean;
}): Promise<WorkerPassSummary> {
  const env = options?.env ?? process.env;
  assertNotificationWorkerAllowed(env);
  const config = buildNotificationWorkerConfig(env, options?.config);
  const adapters = options?.adapters ?? createStage1SimulatedAdapters({ env });

  const startedMs = performance.now();

  const reconciled = options?.skipReconcile
    ? { reconciledIntents: 0 }
    : await reconcileCommittedOpportunities({ limit: config.batchSize * 2, env });

  const ingested = options?.skipIngest
    ? {
        intentsProcessed: 0,
        jobsCreated: 0,
        duplicatesAvoided: 0,
        inAppNoticesCreated: 0,
        skippedIneligibleIntents: 0,
        smsSkippedByReason: {},
      }
    : await ingestPendingNotificationIntents({ batchSize: config.batchSize, maxAttempts: config.maxAttempts, env });

  const recovered = await recoverExpiredNotificationLeases(config.workerId, { env });
  const claimedJobs = await claimDueNotificationJobs(config, { env });

  const settled = await runWithBoundedConcurrency(claimedJobs, config.concurrency, (job) =>
    processClaimedNotificationJob(job, config, adapters, {
      env,
      now: options?.now,
      random: options?.random,
    }),
  );

  let accepted = 0;
  let suppressed = 0;
  let deferred = 0;
  let retried = 0;
  let failedTerminal = 0;
  let ambiguous = 0;
  let fencedOut = 0;
  let crashed = 0;

  for (const item of settled) {
    if (item.status === "rejected") {
      if (item.reason instanceof UnknownCommitOutcomeError) {
        ambiguous += 1;
      } else {
        crashed += 1;
      }
      continue;
    }
    switch (item.value.outcome) {
      case "accepted":
        accepted += 1;
        break;
      case "suppressed":
        suppressed += 1;
        break;
      case "deferred":
        deferred += 1;
        break;
      case "retry_scheduled":
        retried += 1;
        break;
      case "failed_terminal":
        failedTerminal += 1;
        break;
      case "ambiguous":
        ambiguous += 1;
        break;
      case "fenced_out":
        fencedOut += 1;
        break;
    }
  }

  const durationMs = Math.max(0, Math.round(performance.now() - startedMs));

  if (!options?.skipHeartbeat) {
    await recordWorkerHeartbeat(config.workerId, claimedJobs.length > 0 ? "running" : "idle", {
      durationMs,
      processed: claimedJobs.length,
      accepted,
      suppressed,
      retried: retried + deferred,
      failed: failedTerminal,
      ambiguous: ambiguous + recovered.quarantinedDispatching,
    });
  }

  return {
    workerId: config.workerId,
    reconciledIntents: reconciled.reconciledIntents,
    intentsProcessed: ingested.intentsProcessed,
    jobsCreated: ingested.jobsCreated,
    duplicatesAvoided: ingested.duplicatesAvoided,
    reclaimedPreDispatch: recovered.reclaimedPreDispatch,
    quarantinedDispatching: recovered.quarantinedDispatching,
    claimed: claimedJobs.length,
    accepted,
    suppressed,
    deferred,
    retried,
    failedTerminal,
    ambiguous,
    fencedOut,
    crashed,
    durationMs,
  };
}

export type ReconcileAmbiguousResult =
  | { outcome: "reconciled_accepted"; jobId: string; providerRef: string }
  | { outcome: "reconciled_not_found_rescheduled"; jobId: string }
  | { outcome: "reconciled_not_found_terminal"; jobId: string; failureCode: NotificationFailureCode }
  | { outcome: "still_ambiguous"; jobId: string; reason: "provider_unsupported" | "provider_unknown" }
  | { outcome: "not_ambiguous"; jobId: string };

/**
 * Safely reconciles an `AMBIGUOUS` notification ONLY when its channel adapter
 * provides verified idempotency reconciliation (`supportsIdempotencyReconciliation = true`).
 * Never blindly resends when reconciliation is unsupported (e.g., simulated Sparrow SMS).
 */
export async function reconcileAmbiguousNotification(
  jobId: string,
  adapters: NotificationAdapterRegistry,
  options?: {
    config?: Partial<NotificationWorkerConfig>;
    env?: Readonly<Record<string, string | undefined>>;
    now?: () => Date;
  },
): Promise<ReconcileAmbiguousResult> {
  const env = options?.env ?? process.env;
  assertNotificationWorkerAllowed(env);
  const config = buildNotificationWorkerConfig(env, options?.config);

  const snapshot = await transaction(async (client) => {
    const { rows: [row] } = await client.query<{
      id: string;
      channel: NotificationChannel;
      idempotency_key: string;
      correlation_id: string;
      attempt_count: number;
      max_attempts: number;
      fencing_token: number;
      expires_at: Date;
    }>(
      `SELECT id, channel, idempotency_key, correlation_id, attempt_count, max_attempts, fencing_token, expires_at
         FROM supplier_notification_job
        WHERE id = $1 AND state = 'AMBIGUOUS' AND delivery_mode = 'local_simulated'`,
      [jobId],
    );
    return row ?? null;
  });

  if (!snapshot) {
    return { outcome: "not_ambiguous", jobId };
  }

  const adapter = snapshot.channel === "email" ? adapters.email : adapters.sms;
  if (!adapter.supportsIdempotencyReconciliation) {
    return { outcome: "still_ambiguous", jobId, reason: "provider_unsupported" };
  }

  const check = await adapter.reconcile(snapshot.idempotency_key);
  if (check.kind === "unsupported") {
    return { outcome: "still_ambiguous", jobId, reason: "provider_unsupported" };
  }
  if (check.kind === "unknown") {
    return { outcome: "still_ambiguous", jobId, reason: "provider_unknown" };
  }

  return transaction(async (client) => {
    const { rows: [locked] } = await client.query<{
      attempt_count: number;
      max_attempts: number;
      fencing_token: number;
      expires_at: Date;
      now: Date;
    }>(
      `SELECT attempt_count, max_attempts, fencing_token, expires_at, clock_timestamp() AS now
         FROM supplier_notification_job
        WHERE id = $1 AND state = 'AMBIGUOUS' AND fencing_token = $2 AND delivery_mode = 'local_simulated'
        FOR UPDATE`,
      [jobId, snapshot.fencing_token],
    );
    if (!locked) {
      return { outcome: "not_ambiguous", jobId };
    }

    if (check.kind === "accepted") {
      await client.query(
        `UPDATE supplier_notification_job
            SET state = 'PROVIDER_ACCEPTED',
                provider_ref = $2,
                accepted_at = clock_timestamp(),
                last_failure_code = NULL,
                terminal_outcome = 'PROVIDER_ACCEPTED',
                terminal_at = clock_timestamp()
          WHERE id = $1 AND state = 'AMBIGUOUS'`,
        [jobId, check.providerRef],
      );
      await client.query(
        `INSERT INTO supplier_notification_attempt (
           job_id, attempt_number, fencing_token, worker_id, channel,
           provider_name, simulated, idempotency_key, correlation_id,
           outcome, provider_ref, completed_at
         )
         VALUES ($1, $2, $3, $4, $5, 'reconciler', true, $6, $7, 'RECONCILED_ACCEPTED', $8, clock_timestamp())`,
        [
          jobId,
          locked.attempt_count,
          locked.fencing_token,
          config.workerId,
          snapshot.channel,
          snapshot.idempotency_key,
          snapshot.correlation_id,
          check.providerRef,
        ],
      );
      return { outcome: "reconciled_accepted", jobId, providerRef: check.providerRef };
    }

    // Provider proved the notification was never received (not_found).
    const now = options?.now?.() ?? locked.now;
    const retry = computeRetryDecision({
      attemptCount: locked.attempt_count,
      maxAttempts: locked.max_attempts,
      initialDelaySeconds: config.initialRetryDelaySeconds,
      maxDelaySeconds: config.maxRetryDelaySeconds,
      now,
      opportunityExpiresAt: locked.expires_at,
    });

    if (retry.kind === "terminal") {
      await client.query(
        `UPDATE supplier_notification_job
            SET state = 'FAILED_TERMINAL',
                last_failure_code = $2,
                terminal_outcome = 'FAILED_TERMINAL',
                terminal_at = clock_timestamp()
          WHERE id = $1 AND state = 'AMBIGUOUS'`,
        [jobId, retry.failureCode],
      );
      await client.query(
        `INSERT INTO supplier_notification_attempt (
           job_id, attempt_number, fencing_token, worker_id, channel,
           provider_name, simulated, idempotency_key, correlation_id,
           outcome, failure_code, completed_at
         )
         VALUES ($1, $2, $3, $4, $5, 'reconciler', true, $6, $7, 'RECONCILED_NOT_FOUND', $8, clock_timestamp())`,
        [
          jobId,
          locked.attempt_count,
          locked.fencing_token,
          config.workerId,
          snapshot.channel,
          snapshot.idempotency_key,
          snapshot.correlation_id,
          retry.failureCode,
        ],
      );
      return { outcome: "reconciled_not_found_terminal", jobId, failureCode: retry.failureCode };
    }

    await client.query(
      `UPDATE supplier_notification_job
          SET state = 'RETRY_SCHEDULED',
              next_attempt_at = $2
        WHERE id = $1 AND state = 'AMBIGUOUS'`,
      [jobId, retry.nextAttemptAt],
    );
    await client.query(
      `INSERT INTO supplier_notification_attempt (
         job_id, attempt_number, fencing_token, worker_id, channel,
         provider_name, simulated, idempotency_key, correlation_id,
         outcome, completed_at
       )
       VALUES ($1, $2, $3, $4, $5, 'reconciler', true, $6, $7, 'RECONCILED_NOT_FOUND', clock_timestamp())`,
      [
        jobId,
        locked.attempt_count,
        locked.fencing_token,
        config.workerId,
        snapshot.channel,
        snapshot.idempotency_key,
        snapshot.correlation_id,
      ],
    );
    return { outcome: "reconciled_not_found_rescheduled", jobId };
  });
}

const resolutionSchema = z.strictObject({
  jobId: z.uuid(),
  decision: z.enum(["authorize_resend", "mark_failed_terminal"]),
  note: z.string().trim().min(5).max(200),
  expectedFencingToken: z.number().int().min(0).optional(),
});

/**
 * Explicitly authorized platform-operator resolution for quarantined `AMBIGUOUS`
 * notifications that cannot be automatically reconciled.
 * Requires origin check, platform admin, least-privilege `notification_operator.can_resolve_ambiguous`,
 * recent 5-minute authenticator-app assurance, unconflicted operator check, optional fencing-token
 * concurrency guard, and immutable audit event persistence.
 */
export function resolveAmbiguousNotification(headers: Headers, rawCommand: unknown) {
  requireOpportunityOrigin(headers);
  return withActor(headers, async (client, actor, assertSessionCurrent) => {
    assertNotificationWorkerAllowed();
    await requirePlatformAccess(client, actor, { assurance: "recent" });
    await requireUnconflictedOperator(client, actor);
    const { rows: [notifOp] } = await client.query<{
      auth_generation: number;
      can_inspect: boolean;
      can_resolve_ambiguous: boolean;
    }>(`SELECT auth_generation, can_inspect, can_resolve_ambiguous FROM lock_notification_operator($1)`, [actor.id]);
    if (!notifOp?.can_resolve_ambiguous) {
      throw new FoundationError("forbidden", "Notification ambiguous-resolution capability is required.");
    }
    const input = parse(resolutionSchema, rawCommand);

    const { rows: [job] } = await client.query<{
      id: string;
      organization_id: string;
      channel: NotificationChannel;
      attempt_count: number;
      max_attempts: number;
      fencing_token: number;
      idempotency_key: string;
      correlation_id: string;
      state: NotificationState;
      provider_name: SimulatedProviderName | null;
      expires_at: Date;
      delivery_mode: string;
      now: Date;
    }>(
      `SELECT id, organization_id, channel, attempt_count, max_attempts, fencing_token,
              idempotency_key, correlation_id, state, provider_name, expires_at, delivery_mode,
              clock_timestamp() AS now
         FROM supplier_notification_job
        WHERE id = $1
        FOR UPDATE`,
      [input.jobId],
    );

    if (!job || job.state !== "AMBIGUOUS" || job.delivery_mode !== "local_simulated") {
      throw new FoundationError("conflict", "This notification job is not quarantined in AMBIGUOUS state.");
    }

    await requireUnconflictedOperator(client, actor, job.organization_id);

    if (
      input.expectedFencingToken !== undefined &&
      job.fencing_token !== input.expectedFencingToken
    ) {
      throw new FoundationError(
        "conflict",
        "This notification job changed while you were reviewing it. Refresh and inspect the latest attempt history before acting.",
      );
    }

    await assertSessionCurrent();

    const nextFencingToken = job.fencing_token + 1;

    if (input.decision === "mark_failed_terminal") {
      await client.query(
        `UPDATE supplier_notification_job
            SET state = 'FAILED_TERMINAL',
                fencing_token = $2,
                last_failure_code = 'operator_abandoned',
                terminal_outcome = 'FAILED_TERMINAL',
                terminal_at = clock_timestamp()
          WHERE id = $1 AND state = 'AMBIGUOUS'`,
        [job.id, nextFencingToken],
      );
    } else {
      // Operator authorization is NOT proof that an earlier dispatch did not occur.
      // Block resend whenever provider idempotency cannot safely guard against duplicate delivery
      // (e.g., SMS / simulated-sparrow-sms), when the opportunity is expired, or while an earlier
      // DISPATCH_STARTED attempt remains unfinalized.
      if (job.channel === "sms" || job.provider_name === "simulated-sparrow-sms") {
        throw new FoundationError(
          "conflict",
          "Resend is blocked for SMS notifications without verified provider idempotency when prior acceptance is uncertain. Abandon the job or verify delivery out-of-band.",
        );
      }
      if (job.expires_at <= job.now) {
        throw new FoundationError("conflict", "Cannot authorize resend for an expired notification opportunity.");
      }
      const openAttempt = await client.query(
        `SELECT 1 FROM supplier_notification_attempt WHERE job_id = $1 AND outcome = 'DISPATCH_STARTED' LIMIT 1`,
        [job.id],
      );
      if (openAttempt.rowCount) {
        throw new FoundationError("conflict", "An earlier dispatch attempt has not been finalized yet.");
      }

      const nextMaxAttempts = job.attempt_count >= job.max_attempts ? job.max_attempts + 1 : job.max_attempts;
      await client.query(
        `UPDATE supplier_notification_job
            SET state = 'PENDING',
                fencing_token = $2,
                max_attempts = $3,
                next_attempt_at = clock_timestamp()
          WHERE id = $1 AND state = 'AMBIGUOUS'`,
        [job.id, nextFencingToken, nextMaxAttempts],
      );
    }

    await client.query(
      `INSERT INTO supplier_notification_attempt (
         job_id, attempt_number, fencing_token, worker_id, channel,
         provider_name, simulated, idempotency_key, correlation_id,
         outcome, failure_code, completed_at
       )
       VALUES ($1, $2, $3, $4, $5, 'operator', true, $6, $7, 'OPERATOR_RESOLVED', $8, clock_timestamp())`,
      [
        job.id,
        job.attempt_count,
        nextFencingToken,
        `operator:${actor.id}`,
        job.channel,
        job.idempotency_key,
        job.correlation_id,
        input.decision === "mark_failed_terminal" ? "operator_abandoned" : null,
      ],
    );

    await audit(client, actor, {
      type: "supplier_notification",
      action: "ambiguous_resolved",
      id: job.id,
      organizationId: job.organization_id,
      metadata: {
        decision: input.decision,
        channel: job.channel,
        attemptCount: job.attempt_count,
        fencingToken: nextFencingToken,
        providerName: job.provider_name ?? "unknown",
        priorAcceptanceStatus: "uncertain",
      },
    });

    return { jobId: job.id, decision: input.decision };
  });
}

export type LocalWorkerLoopHandle = {
  stop: () => Promise<void>;
  readonly running: boolean;
};

/**
 * Starts a standalone local asynchronous worker loop with graceful shutdown,
 * bounded polling interval, and anti-busy-loop protection.
 * Must NEVER be called inside Next.js request handlers or Vercel serverless functions.
 */
export function startLocalNotificationWorkerLoop(options?: {
  config?: Partial<NotificationWorkerConfig>;
  adapters?: NotificationAdapterRegistry;
  env?: Readonly<Record<string, string | undefined>>;
  onPass?: (summary: WorkerPassSummary) => void;
  onError?: (error: unknown) => void;
}): LocalWorkerLoopHandle {
  const env = options?.env ?? process.env;
  assertNotificationWorkerAllowed(env);
  const config = buildNotificationWorkerConfig(env, options?.config);
  const adapters = options?.adapters ?? createStage1SimulatedAdapters({ env });

  let stopped = false;
  let timer: NodeJS.Timeout | null = null;
  let activePass: Promise<void> | null = null;
  let idleStreak = 0;

  const scheduleNext = (delayMs: number) => {
    if (stopped) return;
    timer = setTimeout(() => {
      timer = null;
      void tick();
    }, delayMs);
  };

  const tick = async () => {
    if (stopped) return;
    activePass = (async () => {
      try {
        const summary = await runNotificationWorkerPass({ config, adapters, env });
        options?.onPass?.(summary);
        const didWork = summary.claimed > 0 || summary.intentsProcessed > 0 || summary.reconciledIntents > 0;
        if (didWork) {
          idleStreak = 0;
          // Brief pause even when busy to prevent CPU/DB hot-looping.
          scheduleNext(Math.min(250, config.pollIntervalMs));
        } else {
          idleStreak = Math.min(idleStreak + 1, 5);
          const idleDelay = Math.min(config.pollIntervalMs * idleStreak, 10_000);
          scheduleNext(idleDelay);
        }
      } catch (error) {
        options?.onError?.(error);
        scheduleNext(Math.min(config.pollIntervalMs * 2, 10_000));
      } finally {
        activePass = null;
      }
    })();
    await activePass;
  };

  scheduleNext(10);

  return {
    get running() {
      return !stopped;
    },
    async stop() {
      if (stopped) return;
      stopped = true;
      if (timer) {
        clearTimeout(timer);
        timer = null;
      }
      try {
        await recordWorkerHeartbeat(config.workerId, "stopping");
      } catch {
        // Best-effort heartbeat update on shutdown.
      }
      if (activePass) {
        await activePass;
      }
      try {
        await recordWorkerHeartbeat(config.workerId, "stopped");
      } catch {
        // Best-effort heartbeat update on shutdown.
      }
    },
  };
}
