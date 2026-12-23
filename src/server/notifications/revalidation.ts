import "server-only";
import type { PoolClient } from "pg";
import {
  isPackageMatchingPolicy,
  isRealWorldMatchingPolicy,
  type RealWorldMatchingPolicy,
} from "@/features/geographic-matching/policy";
import type {
  NotificationChannel,
  NotificationFailureCode,
  NotificationSuppressionReason,
} from "@/features/notifications/contract";
import {
  evaluateQuietHours,
  isSyntheticTestEmail,
  isSyntheticTestPhoneE164,
  type NotificationWorkerConfig,
} from "@/features/notifications/policy";
import { FoundationError } from "@/server/auth/authorization";
import { lockLivePackageGrant } from "@/server/opportunities/packages";
import { lockOrganization } from "@/server/organizations/policy";
import { lockLiveOpportunity } from "@/server/quotations/authorization";

export type RevalidationTargetJob = {
  id: string;
  opportunityId: string;
  organizationId: string;
  recipientId: string;
  channel: NotificationChannel;
  matchPolicy: RealWorldMatchingPolicy;
  recipientGeneration: number;
  membershipGeneration: number;
};

export type PreDispatchRevalidationResult =
  | {
      decision: "allow";
      destination: string;
      effectiveExpiresAt: Date;
    }
  | {
      decision: "suppress";
      reason: NotificationSuppressionReason;
    }
  | {
      decision: "defer";
      failureCode: Extract<NotificationFailureCode, "rate_limited" | "quiet_hours">;
      nextAttemptAt: Date;
    };

type RateLimitWindowSpec = {
  scopeKey: string;
  bucketUnit: "minute" | "hour";
  limit: number;
};

async function reserveRateLimitWindows(
  client: PoolClient,
  channel: NotificationChannel,
  organizationId: string,
  recipientId: string,
  config: NotificationWorkerConfig,
  now: Date,
): Promise<{ allowed: true } | { allowed: false; nextAttemptAt: Date }> {
  const specs: RateLimitWindowSpec[] = [
    { scopeKey: "global:minute", bucketUnit: "minute", limit: config.rateLimits.globalPerMinute[channel] },
    { scopeKey: `org:${organizationId}:hour`, bucketUnit: "hour", limit: config.rateLimits.orgPerHour[channel] },
    { scopeKey: `recipient:${recipientId}:minute`, bucketUnit: "minute", limit: config.rateLimits.recipientPerMinute[channel] },
  ];

  await client.query("SAVEPOINT notif_rate_limit");
  for (const spec of specs) {
    const windowStart =
      spec.bucketUnit === "minute"
        ? new Date(Math.floor(now.getTime() / 60_000) * 60_000)
        : new Date(Math.floor(now.getTime() / 3_600_000) * 3_600_000);
    const nextWindowStart = new Date(
      windowStart.getTime() + (spec.bucketUnit === "minute" ? 60_000 : 3_600_000),
    );

    const { rowCount } = await client.query(
      `INSERT INTO supplier_notification_rate_window (scope_key, channel, window_start, dispatch_count)
       VALUES ($1, $2, $3, 1)
       ON CONFLICT (scope_key, channel, window_start)
       DO UPDATE SET dispatch_count = supplier_notification_rate_window.dispatch_count + 1
        WHERE supplier_notification_rate_window.dispatch_count < $4
       RETURNING dispatch_count`,
      [spec.scopeKey, channel, windowStart, spec.limit],
    );
    if (!rowCount) {
      await client.query("ROLLBACK TO SAVEPOINT notif_rate_limit");
      await client.query("RELEASE SAVEPOINT notif_rate_limit");
      return { allowed: false, nextAttemptAt: nextWindowStart };
    }
  }
  await client.query("RELEASE SAVEPOINT notif_rate_limit");
  return { allowed: true };
}

/**
 * Authoritative pre-dispatch revalidation used for preparation and invocation.
 * Reuses `lockOrganization`, `lockLiveOpportunity` and `lockLivePackageGrant`
 * so notification eligibility never drifts from portal opportunity authorization.
 */
export async function revalidateNotificationPreDispatch(
  client: PoolClient,
  job: RevalidationTargetJob,
  config: NotificationWorkerConfig,
  options: { now?: Date; rateLimitReserved?: boolean } = {},
): Promise<PreDispatchRevalidationResult> {
  // 8. Notification channel permitted by system configuration.
  if (job.channel === "email" && !config.emailEnabled) {
    return { decision: "suppress", reason: "channel_disabled" };
  }
  if (job.channel === "sms" && !config.smsEnabled) {
    return { decision: "suppress", reason: "channel_disabled" };
  }
  if (!isRealWorldMatchingPolicy(job.matchPolicy)) {
    return { decision: "suppress", reason: "policy_closed" };
  }

  // 1-2. Supplier organization exists, is supplier type, active and not suspended.
  const org = await lockOrganization(client, job.organizationId, "read").catch((error: unknown) => {
    if (error instanceof FoundationError && error.code === "missing") return null;
    throw error;
  });
  if (!org || org.type !== "supplier" || org.status !== "active") {
    return { decision: "suppress", reason: "supplier_suspended" };
  }

  // Match consent withdrawal's request-row lock. Read consent in a subsequent
  // statement so a withdrawal committed while waiting is visible to this worker.
  const request = await client.query(
    `SELECT q.id FROM supplier_opportunity g JOIN travel_request q ON q.id=g.request_id
      WHERE (g.id,g.organization_id)=($1,$2) FOR SHARE OF q`,
    [job.opportunityId,job.organizationId],
  );
  if (!request.rowCount) return { decision: "suppress", reason: "policy_closed" };

  const { rows: [clock] } = await client.query<{ now: Date }>("SELECT clock_timestamp() AS now");
  const now = options.now ?? clock!.now;

  // 3, 10-17. Diagnostic pre-check of opportunity, request, revision, consent, owner generation, historical cutoff, and geographic grant.
  const { rows: [snapshot] } = await client.query<{
    opp_org_id: string;
    opp_created_at: Date;
    revoked_at: Date | null;
    opp_expires_at: Date;
    opp_revision: number;
    opp_customer_gen: number;
    opp_issuer: string;
    job_policy: string | null;
    job_mode: string | null;
    job_deadline: Date | null;
    req_status: string;
    req_revision: number;
    consent_withdrawn_at: Date | null;
    consent_expires_at: Date | null;
    owner_status: string;
    owner_email_verified: boolean;
    owner_auth_gen: number;
    live_geo_grant: boolean;
    eligible_from: Date | null;
    control_delivery_mode: string | null;
  }>(
    `SELECT g.organization_id AS opp_org_id,
            g.created_at AS opp_created_at,
            g.revoked_at,
            g.expires_at AS opp_expires_at,
            g.revision AS opp_revision,
            g.customer_auth_generation AS opp_customer_gen,
            g.issuer AS opp_issuer,
            j.policy AS job_policy,
            j.mode AS job_mode,
            j.deadline AS job_deadline,
            q.status AS req_status,
            q.revision AS req_revision,
            c.withdrawn_at AS consent_withdrawn_at,
            c.expires_at AS consent_expires_at,
            u.status AS owner_status,
            u."emailVerified" AS owner_email_verified,
            u.decision_auth_generation AS owner_auth_gen,
            EXISTS (SELECT 1 FROM live_geographic_grant lg WHERE lg.id = g.id) AS live_geo_grant,
            ctrl.eligible_from,
            ctrl.delivery_mode AS control_delivery_mode
       FROM supplier_opportunity g
       JOIN travel_request q ON q.id = g.request_id
       JOIN "user" u ON u.id = q.customer_id
       LEFT JOIN geographic_match_job j ON j.id = g.match_job_id
       LEFT JOIN travel_opportunity_consent c
         ON (c.request_id, c.revision, c.policy_version) = (g.request_id, g.revision, g.policy_version)
       LEFT JOIN supplier_notification_control ctrl
         ON ctrl.pipeline_key = 'real_world_supplier_opportunity_v1'
      WHERE g.id = $1`,
    [job.opportunityId],
  );

  if (!snapshot || snapshot.opp_org_id !== job.organizationId) {
    return { decision: "suppress", reason: "policy_closed" };
  }
  if (
    snapshot.control_delivery_mode !== "local_simulated" ||
    snapshot.eligible_from === null ||
    snapshot.opp_created_at < snapshot.eligible_from
  ) {
    return { decision: "suppress", reason: "policy_closed" };
  }
  if (
    snapshot.opp_issuer !== "geographic_worker" ||
    snapshot.job_mode !== "automatic" ||
    snapshot.job_policy !== job.matchPolicy
  ) {
    return { decision: "suppress", reason: "policy_closed" };
  }
  if (snapshot.revoked_at !== null) {
    return { decision: "suppress", reason: "opportunity_revoked" };
  }
  if (snapshot.req_status !== "submitted") {
    return { decision: "suppress", reason: "request_withdrawn" };
  }
  if (snapshot.req_revision !== snapshot.opp_revision) {
    return { decision: "suppress", reason: "request_superseded" };
  }
  if (snapshot.consent_withdrawn_at !== null) {
    return { decision: "suppress", reason: "consent_withdrawn" };
  }
  if (
    snapshot.owner_status !== "active" ||
    !snapshot.owner_email_verified ||
    snapshot.owner_auth_gen !== snapshot.opp_customer_gen
  ) {
    return { decision: "suppress", reason: "customer_auth_changed" };
  }
  if (
    snapshot.opp_expires_at <= now ||
    (snapshot.consent_expires_at !== null && snapshot.consent_expires_at <= now) ||
    (snapshot.job_deadline !== null && snapshot.job_deadline <= now)
  ) {
    return { decision: "suppress", reason: "opportunity_expired" };
  }
  if (!snapshot.live_geo_grant) {
    return { decision: "suppress", reason: "geographic_grant_revoked" };
  }

  // Authoritative lock and revalidation reusing the exact portal grant authorization helpers.
  const isPackage = isPackageMatchingPolicy(job.matchPolicy);
  const liveGrant = isPackage
    ? await lockLivePackageGrant(client, org, job.opportunityId).catch((error: unknown) => {
        if (error instanceof FoundationError && error.code === "missing") return null;
        throw error;
      })
    : await lockLiveOpportunity(client, org, job.opportunityId, true).catch((error: unknown) => {
        if (error instanceof FoundationError && error.code === "missing") return null;
        throw error;
      });

  if (!liveGrant) {
    return { decision: "suppress", reason: "policy_closed" };
  }
  const effectiveExpiresAt = liveGrant.expiresAt;
  if (effectiveExpiresAt <= now) {
    return { decision: "suppress", reason: "opportunity_expired" };
  }

  // 4-6. Recipient membership and account eligibility locked FOR SHARE.
  const { rows: [recipient] } = await client.query<{
    membership_status: string;
    membership_role: string;
    membership_generation: number;
    user_status: string;
    email_verified: boolean;
    email: string;
    user_generation: number;
  }>(
    `SELECT m.status AS membership_status,
            m.role AS membership_role,
            m.decision_auth_generation AS membership_generation,
            u.status AS user_status,
            u."emailVerified" AS email_verified,
            u.email,
            u.decision_auth_generation AS user_generation
       FROM organization_membership m
       JOIN "user" u ON u.id = m.user_id
      WHERE m.organization_id = $1 AND m.user_id = $2
      FOR SHARE OF m, u`,
    [job.organizationId, job.recipientId],
  );

  if (!recipient || recipient.membership_status !== "active") {
    return { decision: "suppress", reason: "recipient_membership_revoked" };
  }
  if (recipient.membership_role !== "owner" && recipient.membership_role !== "admin") {
    return { decision: "suppress", reason: "recipient_unauthorized_role" };
  }
  if (
    recipient.user_status !== "active" ||
    !recipient.email_verified ||
    recipient.user_generation !== job.recipientGeneration ||
    recipient.membership_generation !== job.membershipGeneration
  ) {
    return { decision: "suppress", reason: "recipient_ineligible" };
  }

  // 7. Resolve and verify destination securely from authoritative tables at dispatch time.
  // Preserves canonical acyclic lock order:
  //   supplier_notification_job -> organization -> request/owner/grant/consent -> organization_membership -> "user" ->
  //   user_contact -> supplier_notification_contact -> supplier_sms_recipient_consent ->
  //   supplier_notification_org_settings -> supplier_opportunity_sms_reservation ->
  //   marketplace_notice_preference.
  let destination: string;
  if (job.channel === "email") {
    if (!recipient.email_verified || !recipient.email) {
      return { decision: "suppress", reason: "unverified_destination" };
    }
    if (!isSyntheticTestEmail(recipient.email)) {
      return { decision: "suppress", reason: "unsafe_recipient_domain" };
    }
    destination = recipient.email;
  } else {
    // 7a. Lock authoritative personal mobile ownership in user_contact.
    const { rows: [userContact] } = await client.query<{
      phone_e164: string | null;
      phone_verified_at: Date | null;
      phone_verification_generation: number;
    }>(
      `SELECT phone_e164, phone_verified_at, phone_verification_generation
         FROM user_contact
        WHERE user_id = $1
        FOR SHARE`,
      [job.recipientId],
    );
    if (!userContact || !userContact.phone_e164 || userContact.phone_verified_at === null) {
      return { decision: "suppress", reason: "unverified_destination" };
    }

    // 7b. Lock supplier_notification_contact and verify personal-account link & current generation.
    const { rows: [contact] } = await client.query<{
      sms_phone_e164: string | null;
      sms_verified_at: Date | null;
      sms_verification_generation: number;
      personal_contact_source: string;
      personal_phone_verification_generation: number | null;
    }>(
      `SELECT sms_phone_e164, sms_verified_at, sms_verification_generation,
              personal_contact_source, personal_phone_verification_generation
         FROM supplier_notification_contact
        WHERE user_id = $1
        FOR SHARE`,
      [job.recipientId],
    );
    if (!contact || !contact.sms_phone_e164 || contact.sms_verified_at === null) {
      return { decision: "suppress", reason: "unverified_destination" };
    }
    if (
      contact.personal_contact_source === "personal_account" &&
      (contact.personal_phone_verification_generation !== userContact.phone_verification_generation ||
        contact.sms_phone_e164 !== userContact.phone_e164)
    ) {
      return { decision: "suppress", reason: "recipient_phone_generation_stale" };
    }
    if (contact.sms_verification_generation !== recipient.user_generation) {
      return { decision: "suppress", reason: "recipient_ineligible" };
    }
    if (contact.sms_phone_e164 !== userContact.phone_e164) {
      return { decision: "suppress", reason: "recipient_phone_generation_stale" };
    }

    // 7c. Verify explicit organization-scoped recipient SMS consent and current generations.
    const { rows: [consent] } = await client.query<{
      status: string;
      phone_verification_generation: number;
      auth_generation: number;
      membership_generation: number;
    }>(
      `SELECT status, phone_verification_generation, auth_generation, membership_generation
         FROM supplier_sms_recipient_consent
        WHERE organization_id = $1 AND user_id = $2
        FOR SHARE`,
      [job.organizationId, job.recipientId],
    );
    if (!consent || consent.status !== "authorized") {
      return { decision: "suppress", reason: "recipient_sms_consent_missing" };
    }
    if (consent.phone_verification_generation !== userContact.phone_verification_generation) {
      return { decision: "suppress", reason: "recipient_phone_generation_stale" };
    }
    if (
      consent.auth_generation !== recipient.user_generation ||
      consent.membership_generation !== recipient.membership_generation
    ) {
      return { decision: "suppress", reason: "recipient_ineligible" };
    }

    // 7d. Verify organization-level SMS enablement and current single primary recipient designation.
    const { rows: [orgSettings] } = await client.query<{
      sms_enabled: boolean;
      primary_sms_recipient_id: string | null;
    }>(
      `SELECT sms_enabled, primary_sms_recipient_id
         FROM supplier_notification_org_settings
        WHERE organization_id = $1
        FOR SHARE`,
      [job.organizationId],
    );
    if (!orgSettings || !orgSettings.sms_enabled) {
      return { decision: "suppress", reason: "organization_sms_disabled" };
    }
    if (!orgSettings.primary_sms_recipient_id) {
      return { decision: "suppress", reason: "no_primary_sms_recipient" };
    }
    if (orgSettings.primary_sms_recipient_id !== job.recipientId) {
      return { decision: "suppress", reason: "not_primary_sms_recipient" };
    }

    // 7e. Verify authoritative organization-opportunity SMS reservation matches this exact job & recipient.
    const { rows: [reservation] } = await client.query<{
      recipient_id: string;
      job_id: string | null;
      phone_verification_generation: number;
    }>(
      `SELECT recipient_id, job_id, phone_verification_generation
         FROM supplier_opportunity_sms_reservation
        WHERE opportunity_id = $1 AND organization_id = $2
        FOR SHARE`,
      [job.opportunityId, job.organizationId],
    );
    if (
      !reservation ||
      reservation.recipient_id !== job.recipientId ||
      (reservation.job_id !== null && reservation.job_id !== job.id)
    ) {
      return { decision: "suppress", reason: "organization_sms_reservation_mismatch" };
    }
    if (
      reservation.phone_verification_generation > 0 &&
      reservation.phone_verification_generation !== userContact.phone_verification_generation
    ) {
      return { decision: "suppress", reason: "recipient_phone_generation_stale" };
    }

    if (!isSyntheticTestPhoneE164(userContact.phone_e164)) {
      return { decision: "suppress", reason: "unsafe_recipient_domain" };
    }
    destination = userContact.phone_e164;
  }

  // 9. Recipient channel notification preferences (serialized with preference writes).
  await client.query("SELECT pg_advisory_xact_lock(hashtextextended($1, 5632))", [job.recipientId]);
  const { rows: [pref] } = await client.query<{ enabled: boolean }>(
    `SELECT CASE WHEN $3 = 'email' THEN email_enabled ELSE sms_enabled END AS enabled
       FROM marketplace_notice_preference
      WHERE organization_id = $1 AND recipient_id = $2`,
    [job.organizationId, job.recipientId, job.channel],
  );
  if (pref && !pref.enabled) {
    return { decision: "suppress", reason: "recipient_preference_disabled" };
  }

  // 18a. Quiet hours deferral (never permanently suppresses unless opportunity expires first).
  const quiet = evaluateQuietHours(now, config.quietHours, job.channel);
  if (quiet.deferred) {
    if (quiet.resumeAt >= effectiveExpiresAt) {
      return { decision: "suppress", reason: "opportunity_expired" };
    }
    return { decision: "defer", failureCode: "quiet_hours", nextAttemptAt: quiet.resumeAt };
  }

  // 18b. Reserve once, in the durable preparation transaction. Invocation
  // revalidates authorization without charging the same attempt twice.
  if (options.rateLimitReserved) return { decision: "allow", destination, effectiveExpiresAt };
  const rate = await reserveRateLimitWindows(client, job.channel, job.organizationId, job.recipientId, config, now);
  if (!rate.allowed) {
    if (rate.nextAttemptAt >= effectiveExpiresAt) {
      return { decision: "suppress", reason: "opportunity_expired" };
    }
    return { decision: "defer", failureCode: "rate_limited", nextAttemptAt: rate.nextAttemptAt };
  }

  return { decision: "allow", destination, effectiveExpiresAt };
}
