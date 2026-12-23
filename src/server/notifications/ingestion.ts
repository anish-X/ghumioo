import "server-only";
import type { PoolClient } from "pg";
import {
  isRealWorldMatchingPolicy,
  realWorldMatchingPolicies,
  type RealWorldMatchingPolicy,
} from "@/features/geographic-matching/policy";
import {
  buildNotificationIdempotencyKey,
  evaluatePrimarySmsRecipientEligibility,
  templateKeyForMatchPolicy,
  type SmsConsentStatus,
} from "@/features/notifications/contract";
import {
  buildNotificationWorkerConfig,
  evaluateNotificationWorkerGate,
  toursPilotExternalDeliveryClosed,
} from "@/features/notifications/policy";
import { transaction } from "@/server/database/connection";
import { foundationConfig } from "@/server/database/environment";
import { hostedWorkerSimulationPool } from "@/server/database/hosted-worker-simulation";

export const notificationPipelineKey = "real_world_supplier_opportunity_v1" as const;

export function assertNotificationWorkerAllowed(env: Readonly<Record<string, string | undefined>> = process.env) {
  // The runtime's pilot restriction takes precedence over a retained worker
  // configuration and the separately scoped staging simulation exception.
  if (toursPilotExternalDeliveryClosed(process.env) || toursPilotExternalDeliveryClosed(env)) {
    throw new Error("Stage 1 supplier notification worker is disabled (tours_pilot_in_app_only).");
  }
  if (hostedWorkerSimulationPool()) return;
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

type PrimarySmsCandidateRow = {
  sms_enabled: boolean;
  primary_sms_recipient_id: string | null;
  designation_generation: number;
  user_id: string | null;
  user_status: string | null;
  email_verified: boolean | null;
  user_generation: number | null;
  membership_status: string | null;
  membership_role: string | null;
  membership_generation: number | null;
  phone_e164: string | null;
  phone_verified_at: Date | null;
  phone_verification_generation: number | null;
  consent_status: SmsConsentStatus | null;
  consent_phone_generation: number | null;
  consent_auth_generation: number | null;
  consent_membership_generation: number | null;
  consent_generation: number | null;
  pref_sms_enabled: boolean | null;
};

async function materializeJobsForIntent(
  client: PoolClient,
  intent: IntentRow,
  maxAttempts: number,
  createInAppNotice: boolean,
): Promise<{
  jobsCreated: number;
  duplicatesAvoided: number;
  inAppNoticesCreated: number;
  skippedIneligible: boolean;
  smsSkippedReason: string | null;
}> {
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
    return {
      jobsCreated: 0,
      duplicatesAvoided: 0,
      inAppNoticesCreated: 0,
      skippedIneligible: true,
      smsSkippedReason: null,
    };
  }

  // 1. Resolve all eligible owner/admin recipients for in-app notices and email jobs.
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

    // Independent email notification job for every eligible verified recipient.
    const emailIdempotencyKey = buildNotificationIdempotencyKey({
      opportunityId: intent.opportunity_id,
      recipientId: recipient.user_id,
      channel: "email",
      purpose: "opportunity_issued",
    });
    const insertedEmail = await client.query(
      `INSERT INTO supplier_notification_job (
         opportunity_id, organization_id, recipient_id, channel, purpose,
         match_policy, template_key, recipient_generation, membership_generation,
         idempotency_key, correlation_id, state, max_attempts, next_attempt_at, expires_at, delivery_mode
       )
       VALUES ($1, $2, $3, 'email', 'opportunity_issued', $4, $5, $6, $7, $8, $9, 'PENDING', $10, clock_timestamp(), $11, 'local_simulated')
       ON CONFLICT (opportunity_id, recipient_id, channel) DO NOTHING`,
      [
        intent.opportunity_id,
        intent.organization_id,
        recipient.user_id,
        intent.match_policy,
        templateKey,
        recipient.user_generation,
        recipient.membership_generation,
        emailIdempotencyKey,
        intent.correlation_id,
        maxAttempts,
        intent.expires_at,
      ],
    );
    if ((insertedEmail.rowCount ?? 0) > 0) {
      jobsCreated += 1;
    } else {
      duplicatesAvoided += 1;
    }
  }

  // 2. Resolve the single authorized primary SMS recipient for the organization and
  // atomically reserve (opportunity_id, organization_id) so at most ONE SMS job can
  // ever be materialized per opportunity per supplier organization — even across
  // recipient replacement, matching replay, or concurrent ingestion.
  let smsSkippedReason: string | null = null;
  const { rows: [primary] } = await client.query<PrimarySmsCandidateRow>(
    `SELECT s.sms_enabled,
            s.primary_sms_recipient_id,
            s.designation_generation,
            u.id AS user_id,
            u.status AS user_status,
            u."emailVerified" AS email_verified,
            u.decision_auth_generation AS user_generation,
            m.status AS membership_status,
            m.role AS membership_role,
            m.decision_auth_generation AS membership_generation,
            uc.phone_e164,
            uc.phone_verified_at,
            uc.phone_verification_generation,
            c.status AS consent_status,
            c.phone_verification_generation AS consent_phone_generation,
            c.auth_generation AS consent_auth_generation,
            c.membership_generation AS consent_membership_generation,
            c.consent_generation,
            pref.sms_enabled AS pref_sms_enabled
       FROM supplier_notification_org_settings s
       LEFT JOIN organization_membership m
         ON m.organization_id = s.organization_id AND m.user_id = s.primary_sms_recipient_id
       LEFT JOIN "user" u ON u.id = s.primary_sms_recipient_id
       LEFT JOIN user_contact uc ON uc.user_id = u.id
       LEFT JOIN supplier_sms_recipient_consent c
         ON c.organization_id = s.organization_id AND c.user_id = s.primary_sms_recipient_id
       LEFT JOIN marketplace_notice_preference pref
         ON pref.organization_id = s.organization_id AND pref.recipient_id = s.primary_sms_recipient_id
      WHERE s.organization_id = $1`,
    [intent.organization_id],
  );

  if (!primary || !primary.sms_enabled) {
    smsSkippedReason = "organization_sms_disabled";
  } else if (!primary.primary_sms_recipient_id || !primary.user_id) {
    smsSkippedReason = "no_primary_sms_recipient";
  } else {
    const eligibility = evaluatePrimarySmsRecipientEligibility({
      organizationActive: intent.org_status === "active",
      organizationType: intent.org_type,
      membershipActive: primary.membership_status === "active",
      membershipRole: primary.membership_role ?? "member",
      userActive: primary.user_status === "active",
      emailVerified: Boolean(primary.email_verified),
      phoneVerified: Boolean(primary.phone_e164 && primary.phone_verified_at),
      consentStatus: primary.consent_status ?? "not_authorized",
      consentPhoneGenerationMatches:
        primary.phone_verification_generation !== null &&
        primary.consent_phone_generation === primary.phone_verification_generation,
      consentAuthGenerationMatches:
        primary.user_generation !== null && primary.consent_auth_generation === primary.user_generation,
      consentMembershipGenerationMatches:
        primary.membership_generation !== null &&
        primary.consent_membership_generation === primary.membership_generation,
      personalSmsPreferenceEnabled: primary.pref_sms_enabled ?? true,
      organizationSmsEnabled: primary.sms_enabled,
    });

    if (!eligibility.canReceiveDispatch) {
      smsSkippedReason = eligibility.blockingReason ?? "recipient_ineligible";
    } else {
      // Atomically claim the single organization-opportunity SMS reservation.
      const reserved = await client.query<{ recipient_id: string }>(
        `INSERT INTO supplier_opportunity_sms_reservation (
           opportunity_id, organization_id, recipient_id,
           designation_generation, consent_generation, phone_verification_generation, delivery_mode
         )
         VALUES ($1, $2, $3, $4, $5, $6, 'local_simulated')
         ON CONFLICT (opportunity_id, organization_id) DO NOTHING
         RETURNING recipient_id`,
        [
          intent.opportunity_id,
          intent.organization_id,
          primary.user_id,
          primary.designation_generation,
          primary.consent_generation ?? 0,
          primary.phone_verification_generation ?? 0,
        ],
      );

      let activeReservationRecipient = reserved.rows[0]?.recipient_id ?? null;
      if (!activeReservationRecipient) {
        // Reservation already existed (replay, restart, or recipient change after prior materialization).
        const { rows: [existingRes] } = await client.query<{
          recipient_id: string;
          job_id: string | null;
        }>(
          `SELECT recipient_id, job_id
             FROM supplier_opportunity_sms_reservation
            WHERE opportunity_id = $1 AND organization_id = $2`,
          [intent.opportunity_id, intent.organization_id],
        );
        if (existingRes && existingRes.recipient_id === primary.user_id && !existingRes.job_id) {
          activeReservationRecipient = existingRes.recipient_id;
        } else {
          duplicatesAvoided += 1;
        }
      }

      if (activeReservationRecipient === primary.user_id) {
        const smsIdempotencyKey = buildNotificationIdempotencyKey({
          opportunityId: intent.opportunity_id,
          recipientId: primary.user_id,
          channel: "sms",
          purpose: "opportunity_issued",
        });
        const { rows: [insertedSms] } = await client.query<{ id: string }>(
          `INSERT INTO supplier_notification_job (
             opportunity_id, organization_id, recipient_id, channel, purpose,
             match_policy, template_key, recipient_generation, membership_generation,
             idempotency_key, correlation_id, state, max_attempts, next_attempt_at, expires_at, delivery_mode
           )
           VALUES ($1, $2, $3, 'sms', 'opportunity_issued', $4, $5, $6, $7, $8, $9, 'PENDING', $10, clock_timestamp(), $11, 'local_simulated')
           ON CONFLICT (opportunity_id, recipient_id, channel) DO NOTHING
           RETURNING id`,
          [
            intent.opportunity_id,
            intent.organization_id,
            primary.user_id,
            intent.match_policy,
            templateKey,
            primary.user_generation!,
            primary.membership_generation!,
            smsIdempotencyKey,
            intent.correlation_id,
            maxAttempts,
            intent.expires_at,
          ],
        );
        if (insertedSms) {
          await client.query(
            `UPDATE supplier_opportunity_sms_reservation
                SET job_id = $3
              WHERE opportunity_id = $1 AND organization_id = $2 AND job_id IS NULL`,
            [intent.opportunity_id, intent.organization_id, insertedSms.id],
          );
          jobsCreated += 1;
        } else {
          duplicatesAvoided += 1;
        }
      }
    }
  }

  return {
    jobsCreated,
    duplicatesAvoided,
    inAppNoticesCreated,
    skippedIneligible: false,
    smsSkippedReason,
  };
}

export type IngestResult = {
  intentsProcessed: number;
  jobsCreated: number;
  duplicatesAvoided: number;
  inAppNoticesCreated: number;
  skippedIneligibleIntents: number;
  smsSkippedByReason: Record<string, number>;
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
      smsSkippedByReason: {},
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
      if (outcome.smsSkippedReason) {
        summary.smsSkippedByReason[outcome.smsSkippedReason] =
          (summary.smsSkippedByReason[outcome.smsSkippedReason] ?? 0) + 1;
      }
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
        smsSkippedByReason: {},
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
      smsSkippedByReason: outcome.smsSkippedReason ? { [outcome.smsSkippedReason]: 1 } : {},
    };
  });
}
