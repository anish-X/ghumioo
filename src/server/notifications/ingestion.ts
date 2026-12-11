import "server-only";
import type { PoolClient } from "pg";
import {
  isRealWorldMatchingPolicy,
  realWorldMatchingPolicies,
  type RealWorldMatchingPolicy,
} from "@/features/geographic-matching/policy";
import {
  buildNotificationIdempotencyKey,
  notificationChannels,
  templateKeyForMatchPolicy,
} from "@/features/notifications/contract";
import {
  buildNotificationWorkerConfig,
  evaluateNotificationWorkerGate,
} from "@/features/notifications/policy";
import { transaction } from "@/server/database/connection";
import { foundationConfig } from "@/server/database/environment";

export const notificationPipelineKey = "real_world_supplier_opportunity_v1" as const;

export function assertNotificationWorkerAllowed(env: Readonly<Record<string, string | undefined>> = process.env) {
  const gate = evaluateNotificationWorkerGate(env, foundationConfig());
  if (!gate.allowed) {
    throw new Error(`Stage 1 supplier notification worker is disabled (${gate.reason}).`);
  }
  return gate;
}

export type ReconcileResult = {
  reconciledIntents: number;
};

/**
 * Durable reconciliation discovering committed real-world automatic opportunities
 * created on or after `supplier_notification_control.eligible_from` that do not yet
 * have a `supplier_notification_intent` row.
 * Historical opportunities before `eligible_from` are never automatically backfilled.
 */
export async function reconcileCommittedOpportunities(options?: {
  limit?: number;
  env?: Readonly<Record<string, string | undefined>>;
}): Promise<ReconcileResult> {
  assertNotificationWorkerAllowed(options?.env);
  const limit = Math.max(1, Math.min(options?.limit ?? 100, 500));

  return transaction(async (client) => {
    const { rowCount } = await client.query(
      `INSERT INTO supplier_notification_intent (opportunity_id, organization_id, match_job_id, match_policy, delivery_mode)
       SELECT g.id, g.organization_id, g.match_job_id, j.policy, 'local_simulated'
         FROM supplier_opportunity g
         JOIN geographic_match_job j ON j.id = g.match_job_id
         JOIN supplier_notification_control ctrl ON ctrl.pipeline_key = $1
        WHERE g.issuer = 'geographic_worker'
          AND j.mode = 'automatic'
          AND j.policy = ANY($2::text[])
          AND ctrl.delivery_mode = 'local_simulated'
          AND g.created_at >= ctrl.eligible_from
          AND g.revoked_at IS NULL
          AND g.expires_at > clock_timestamp()
          AND NOT EXISTS (
            SELECT 1 FROM supplier_notification_intent i WHERE i.opportunity_id = g.id
          )
        ORDER BY g.created_at, g.id
        LIMIT $3
       ON CONFLICT (opportunity_id) DO NOTHING`,
      [notificationPipelineKey, realWorldMatchingPolicies, limit],
    );
    return { reconciledIntents: rowCount ?? 0 };
  });
}

type IntentRow = {
  opportunity_id: string;
  organization_id: string;
  match_job_id: string;
  match_policy: RealWorldMatchingPolicy;
  correlation_id: string;
  opp_created_at: Date;
  eligible_from: Date | null;
  control_delivery_mode: string | null;
  revoked_at: Date | null;
  expires_at: Date;
  org_status: string;
  org_type: string;
};

type RecipientRow = {
  user_id: string;
  user_generation: number;
  membership_generation: number;
};

async function materializeJobsForIntent(
  client: PoolClient,
  intent: IntentRow,
  maxAttempts: number,
  createInAppNotice: boolean,
): Promise<{ jobsCreated: number; duplicatesAvoided: number; inAppNoticesCreated: number; skippedIneligible: boolean }> {
  const { rows: [clock] } = await client.query<{ now: Date }>("SELECT clock_timestamp() AS now");
  const now = clock!.now;

  if (
    !isRealWorldMatchingPolicy(intent.match_policy) ||
    intent.control_delivery_mode !== "local_simulated" ||
    intent.eligible_from === null ||
    intent.opp_created_at < intent.eligible_from ||
    intent.revoked_at !== null ||
    intent.expires_at <= now ||
    intent.org_status !== "active" ||
    intent.org_type !== "supplier"
  ) {
    return { jobsCreated: 0, duplicatesAvoided: 0, inAppNoticesCreated: 0, skippedIneligible: true };
  }

  const { rows: recipients } = await client.query<RecipientRow>(
    `SELECT u.id AS user_id,
            u.decision_auth_generation AS user_generation,
            m.decision_auth_generation AS membership_generation
       FROM organization_membership m
       JOIN "user" u ON u.id = m.user_id
      WHERE m.organization_id = $1
        AND m.status = 'active'
        AND m.role IN ('owner', 'admin')
        AND u.status = 'active'
        AND u."emailVerified"
      ORDER BY u.id`,
    [intent.organization_id],
  );

  const templateKey = templateKeyForMatchPolicy(intent.match_policy);
  let jobsCreated = 0;
  let duplicatesAvoided = 0;
  let inAppNoticesCreated = 0;

  for (const recipient of recipients) {
    if (createInAppNotice) {
      const inAppRes = await client.query(
        `INSERT INTO marketplace_notice
          (opportunity_id, organization_id, recipient_id, recipient_generation, membership_generation, expires_at)
         VALUES ($1, $2, $3, $4, $5, $6)
         ON CONFLICT (opportunity_id, recipient_id, template) DO NOTHING`,
        [
          intent.opportunity_id,
          intent.organization_id,
          recipient.user_id,
          recipient.user_generation,
          recipient.membership_generation,
          intent.expires_at,
        ],
      );
      inAppNoticesCreated += inAppRes.rowCount ?? 0;
    }

    for (const channel of notificationChannels) {
      const idempotencyKey = buildNotificationIdempotencyKey({
        opportunityId: intent.opportunity_id,
        recipientId: recipient.user_id,
        channel,
        purpose: "opportunity_issued",
      });
      const inserted = await client.query(
        `INSERT INTO supplier_notification_job (
           opportunity_id, organization_id, recipient_id, channel, purpose,
           match_policy, template_key, recipient_generation, membership_generation,
           idempotency_key, correlation_id, state, max_attempts, next_attempt_at, expires_at, delivery_mode
         )
         VALUES ($1, $2, $3, $4, 'opportunity_issued', $5, $6, $7, $8, $9, $10, 'PENDING', $11, clock_timestamp(), $12, 'local_simulated')
         ON CONFLICT (opportunity_id, recipient_id, channel) DO NOTHING`,
        [
          intent.opportunity_id,
          intent.organization_id,
          recipient.user_id,
          channel,
          intent.match_policy,
          templateKey,
          recipient.user_generation,
          recipient.membership_generation,
          idempotencyKey,
          intent.correlation_id,
          maxAttempts,
          intent.expires_at,
        ],
      );
      if ((inserted.rowCount ?? 0) > 0) {
        jobsCreated += 1;
      } else {
        duplicatesAvoided += 1;
      }
    }
  }

  return { jobsCreated, duplicatesAvoided, inAppNoticesCreated, skippedIneligible: false };
}

export type IngestResult = {
  intentsProcessed: number;
  jobsCreated: number;
  duplicatesAvoided: number;
  inAppNoticesCreated: number;
  skippedIneligibleIntents: number;
};

/**
 * Claims un-ingested durable intents using `FOR UPDATE SKIP LOCKED` and materializes
 * unique logical `(opportunity_id, recipient_id, channel)` notification jobs.
 * Safe under concurrent workers, crashes and restarts.
 */
export async function ingestPendingNotificationIntents(options?: {
  batchSize?: number;
  maxAttempts?: number;
  createInAppNotice?: boolean;
  env?: Readonly<Record<string, string | undefined>>;
}): Promise<IngestResult> {
  const env = options?.env ?? process.env;
  assertNotificationWorkerAllowed(env);
  const config = buildNotificationWorkerConfig(env);
  const batchSize = Math.max(1, Math.min(options?.batchSize ?? config.batchSize, 200));
  const maxAttempts = options?.maxAttempts ?? config.maxAttempts;
  const createInAppNotice = options?.createInAppNotice ?? true;

  return transaction(async (client) => {
    const { rows: intents } = await client.query<IntentRow>(
      `SELECT i.opportunity_id, i.organization_id, i.match_job_id, i.match_policy, i.correlation_id,
              g.created_at AS opp_created_at, ctrl.eligible_from, ctrl.delivery_mode AS control_delivery_mode,
              g.revoked_at, g.expires_at, o.status AS org_status, o.type AS org_type
         FROM supplier_notification_intent i
         JOIN supplier_opportunity g ON (g.id, g.organization_id) = (i.opportunity_id, i.organization_id)
         JOIN organization o ON o.id = i.organization_id
         LEFT JOIN supplier_notification_control ctrl ON ctrl.pipeline_key = $2
        WHERE i.ingested_at IS NULL
          AND i.delivery_mode = 'local_simulated'
        ORDER BY i.created_at, i.opportunity_id
        LIMIT $1
        FOR UPDATE OF i SKIP LOCKED`,
      [batchSize, notificationPipelineKey],
    );

    const summary: IngestResult = {
      intentsProcessed: 0,
      jobsCreated: 0,
      duplicatesAvoided: 0,
      inAppNoticesCreated: 0,
      skippedIneligibleIntents: 0,
    };

    for (const intent of intents) {
      const outcome = await materializeJobsForIntent(client, intent, maxAttempts, createInAppNotice);
      await client.query(
        `UPDATE supplier_notification_intent SET ingested_at = clock_timestamp() WHERE opportunity_id = $1`,
        [intent.opportunity_id],
      );
      summary.intentsProcessed += 1;
      summary.jobsCreated += outcome.jobsCreated;
      summary.duplicatesAvoided += outcome.duplicatesAvoided;
      summary.inAppNoticesCreated += outcome.inAppNoticesCreated;
      if (outcome.skippedIneligible) summary.skippedIneligibleIntents += 1;
    }

    return summary;
  });
}

/**
 * Idempotent replay of ingestion for a specific committed opportunity.
 * Proves database-enforced deduplication prevents duplicate logical jobs or in-app notices.
 */
export async function replayOpportunityIngestion(
  opportunityId: string,
  options?: {
    maxAttempts?: number;
    createInAppNotice?: boolean;
    env?: Readonly<Record<string, string | undefined>>;
  },
): Promise<IngestResult> {
  const env = options?.env ?? process.env;
  assertNotificationWorkerAllowed(env);
  const config = buildNotificationWorkerConfig(env);
  const maxAttempts = options?.maxAttempts ?? config.maxAttempts;
  const createInAppNotice = options?.createInAppNotice ?? true;

  return transaction(async (client) => {
    const { rows: [intent] } = await client.query<IntentRow>(
      `SELECT i.opportunity_id, i.organization_id, i.match_job_id, i.match_policy, i.correlation_id,
              g.created_at AS opp_created_at, ctrl.eligible_from, ctrl.delivery_mode AS control_delivery_mode,
              g.revoked_at, g.expires_at, o.status AS org_status, o.type AS org_type
         FROM supplier_notification_intent i
         JOIN supplier_opportunity g ON (g.id, g.organization_id) = (i.opportunity_id, i.organization_id)
         JOIN organization o ON o.id = i.organization_id
         LEFT JOIN supplier_notification_control ctrl ON ctrl.pipeline_key = $2
        WHERE i.opportunity_id = $1
          AND i.delivery_mode = 'local_simulated'
        FOR UPDATE OF i`,
      [opportunityId, notificationPipelineKey],
    );
    if (!intent) {
      return {
        intentsProcessed: 0,
        jobsCreated: 0,
        duplicatesAvoided: 0,
        inAppNoticesCreated: 0,
        skippedIneligibleIntents: 0,
      };
    }

    const outcome = await materializeJobsForIntent(client, intent, maxAttempts, createInAppNotice);
    if (!intent.revoked_at) {
      await client.query(
        `UPDATE supplier_notification_intent SET ingested_at = coalesce(ingested_at, clock_timestamp()) WHERE opportunity_id = $1`,
        [intent.opportunity_id],
      );
    }
    return {
      intentsProcessed: 1,
      jobsCreated: outcome.jobsCreated,
      duplicatesAvoided: outcome.duplicatesAvoided,
      inAppNoticesCreated: outcome.inAppNoticesCreated,
      skippedIneligibleIntents: outcome.skippedIneligible ? 1 : 0,
    };
  });
}
