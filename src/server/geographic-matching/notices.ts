import "server-only";
import type { PoolClient } from "pg";
import { isRealWorldMatchingPolicy, realWorldMatchingPolicies } from "@/features/geographic-matching/policy";
import { toursPilotExternalDeliveryClosed } from "@/features/notifications/policy";
import { FoundationError } from "@/server/auth/authorization";
import { transaction } from "@/server/database/connection";
import { foundationConfig } from "@/server/database/environment";
import { smtpTransport } from "@/server/email/transport";
import { lockOrganization } from "@/server/organizations/policy";
import { lockLiveOpportunity } from "@/server/quotations/authorization";
import { geographicMode } from "./policy";

export const opportunityNotice = "A new travel opportunity is available on Ghumioo. Sign in to your supplier portal to review and submit a quotation.";

export async function enqueueMarketplaceNotice(client: PoolClient, opportunity: string, organization: string, expiresAt: Date) {
  await client.query(
    `WITH notices AS (
       INSERT INTO marketplace_notice (opportunity_id,organization_id,recipient_id,recipient_generation,membership_generation,expires_at)
       SELECT $1,m.organization_id,u.id,u.decision_auth_generation,m.decision_auth_generation,$3
       FROM organization_membership m JOIN "user" u ON u.id = m.user_id
       WHERE m.organization_id = $2 AND m.status = 'active' AND m.role IN ('owner','admin')
         AND u.status = 'active' AND u."emailVerified" AND $3::timestamptz > statement_timestamp()
       ON CONFLICT DO NOTHING RETURNING id,organization_id,recipient_id
     ) INSERT INTO marketplace_notice_delivery(notice_id,channel,state)
       SELECT n.id,ch.channel,CASE ch.channel WHEN 'in_app' THEN 'delivered' ELSE 'queued' END
       FROM notices n CROSS JOIN (VALUES ('in_app'),('email'),('sms')) AS ch(channel)
       LEFT JOIN marketplace_notice_preference p ON (p.organization_id,p.recipient_id) = (n.organization_id,n.recipient_id)
       WHERE ch.channel = 'in_app' OR ($4::boolean AND ((ch.channel = 'email' AND coalesce(p.email_enabled,true))
         OR (ch.channel = 'sms' AND coalesce(p.sms_enabled,true))))
       ON CONFLICT DO NOTHING`, [opportunity, organization, expiresAt, !toursPilotExternalDeliveryClosed(process.env)],
  );
}

type Delivery = { notice_id: string; channel: "sms" | "email"; lease_token: string; attempts: number };
type DeliveryState = "accepted" | "retry" | "failed" | "ambiguous" | "suppressed";

function fixtureNoticeDeliveryEnabled() {
  return !toursPilotExternalDeliveryClosed(process.env) && geographicMode() === "automatic";
}

export async function leaseMarketplaceDelivery() {
  if (!fixtureNoticeDeliveryEnabled()) return;
  return transaction(async client => {
    await client.query(
      `UPDATE marketplace_notice_delivery SET state = 'ambiguous',reason = 'worker_interrupted',lease_token = NULL,lease_until = NULL
       WHERE state = 'sending' AND lease_until <= statement_timestamp()`,
    );
    const { rows: [delivery] } = await client.query<Delivery>(
      `UPDATE marketplace_notice_delivery d SET state = 'sending',lease_token = gen_random_uuid(),
         lease_until = statement_timestamp() + interval '30 seconds'
       FROM (SELECT d.notice_id,d.channel FROM marketplace_notice_delivery d
         JOIN marketplace_notice n ON n.id = d.notice_id JOIN supplier_opportunity g ON g.id = n.opportunity_id
         LEFT JOIN geographic_match_job j ON j.id = g.match_job_id
         WHERE consumer_quote_category(g.category_id)
           AND (j.policy IS NULL OR NOT (j.policy = ANY($1::text[])))
           AND d.state IN ('queued','retry') AND due_at <= statement_timestamp()
         ORDER BY due_at,notice_id,channel LIMIT 1 FOR UPDATE OF d SKIP LOCKED) due
       WHERE (d.notice_id,d.channel) = (due.notice_id,due.channel)
       RETURNING d.notice_id,d.channel,d.lease_token,d.attempts`,
      [realWorldMatchingPolicies],
    );
    return delivery;
  });
}

function providerFailure(error: unknown): { state: DeliveryState; reason: string } {
  const code = typeof error === "object" && error && "responseCode" in error ? Number(error.responseCode) : 0;
  // An explicit negative SMTP response means the server did not accept it.
  if (code >= 400 && code < 500) return { state: "retry", reason: "retryable_rejection" };
  if (code >= 500 && code < 600) return { state: "failed", reason: "permanent_rejection" };
  return { state: "ambiguous", reason: "unknown_acceptance" };
}

async function submitFixtureNotice(delivery: Delivery, email: string) {
  if (!fixtureNoticeDeliveryEnabled()) return { state: "suppressed" as const, reason: "scope_closed" };
  const config = foundationConfig();
  if (!config?.smtp) return { state: "suppressed" as const, reason: "scope_closed" };
  if (delivery.channel === "sms") {
    const outcome = process.env.GHUMIOO_FAKE_SMS_RESULT;
    if (outcome === "ambiguous") return { state: "ambiguous" as const, reason: "unknown_acceptance" };
    if (outcome === "fail") return { state: "failed" as const, reason: "permanent_rejection" };
    if (outcome === "retry-once" && delivery.attempts === 0) return { state: "retry" as const, reason: "retryable_rejection" };
    // No phone address is collected or passed to the fake provider.
    return { state: "accepted" as const, reason: null, ref: `fixture-sms:${delivery.notice_id}` };
  }
  // Validate the address at the final adapter boundary. No arbitrary headers,
  // remote SMTP or real recipients can enter this fixture sender.
  if (!/^[a-z0-9._+%-]+@[a-z0-9.-]+\.test$/i.test(email)) return { state: "suppressed" as const, reason: "unsafe_recipient" };
  const transport = smtpTransport(config.smtp);
  try {
    const result = await transport.sendMail({
      from: "opportunities@ghumioo.example.test", to: email, subject: "New travel opportunity",
      text: `${opportunityNotice}\n\n${new URL("/supplier", config.origin).href}`,
      messageId: `<opportunity-${delivery.notice_id}@ghumioo.example.test>`,
    });
    return result.accepted.length
      ? { state: "accepted" as const, reason: null, ref: `fixture-email:${delivery.notice_id}` }
      : { state: "failed" as const, reason: "permanent_rejection" };
  } catch (error) {
    return providerFailure(error);
  } finally {
    transport.close();
  }
}

export async function dispatchMarketplaceDelivery(delivery: Delivery) {
  if (!fixtureNoticeDeliveryEnabled()) return;
  return transaction(async client => {
    const { rows: [job] } = await client.query<{ organization_id: string; opportunity_id: string; recipient_id: string; match_policy: string | null }>(
      `SELECT n.organization_id,n.opportunity_id,n.recipient_id,j.policy AS match_policy FROM marketplace_notice_delivery d
       JOIN marketplace_notice n ON n.id = d.notice_id
       JOIN supplier_opportunity g ON g.id = n.opportunity_id
       LEFT JOIN geographic_match_job j ON j.id = g.match_job_id
       WHERE (d.notice_id,d.channel,d.lease_token,d.state) = ($1,$2,$3,'sending')
         AND d.lease_until > statement_timestamp() FOR UPDATE OF d`,
      [delivery.notice_id, delivery.channel, delivery.lease_token],
    );
    if (!job) return;
    const save = (state: DeliveryState, reason: string | null, attempt = false, ref: string | null = null) => client.query(
      `UPDATE marketplace_notice_delivery SET state = $4,reason = $5,provider_ref = $6,
        attempts = attempts + $7, lease_token = NULL,lease_until = NULL,
        accepted_at = CASE WHEN $4 = 'accepted' THEN statement_timestamp() ELSE NULL END,
        due_at = statement_timestamp() + interval '5 seconds' * (attempts + 1)
       WHERE (notice_id,channel,lease_token) = ($1,$2,$3)`,
      [delivery.notice_id, delivery.channel, delivery.lease_token, state, reason, ref, Number(attempt)],
    );
    if (job.match_policy && isRealWorldMatchingPolicy(job.match_policy)) return save("suppressed", "scope_closed");
    const org = await lockOrganization(client, job.organization_id, "read");
    const grant = await lockLiveOpportunity(client, org, job.opportunity_id).catch((error: unknown) => {
      if (error instanceof FoundationError && error.code === "missing") return null;
      throw error;
    });
    if (!grant) return save("suppressed", "scope_closed");
    const { rows: [recipient] } = await client.query<{ email: string }>(
      `SELECT u.email FROM marketplace_notice n JOIN "user" u ON u.id = n.recipient_id
       JOIN organization_membership m ON (m.organization_id,m.user_id) = (n.organization_id,n.recipient_id)
       WHERE n.id = $1 AND m.status = 'active' AND m.role IN ('owner','admin')
         AND u.status = 'active' AND u."emailVerified" AND n.expires_at > statement_timestamp()
         AND (n.recipient_generation,n.membership_generation) = (u.decision_auth_generation,m.decision_auth_generation)
       FOR SHARE OF u,m`, [delivery.notice_id],
    );
    if (!recipient || +grant.expiresAt <= Date.now()) return save("suppressed", "scope_closed");
    // Preference writes and actual dispatch serialize on this recipient key.
    await client.query("SELECT pg_advisory_xact_lock(hashtextextended($1,5632))", [job.recipient_id]);
    const { rows: [permission] } = await client.query<{ channel: boolean; sending: number }>(
      `SELECT coalesce((SELECT CASE WHEN $3 = 'email' THEN email_enabled ELSE sms_enabled END
         FROM marketplace_notice_preference WHERE (organization_id,recipient_id) = ($1,$2)),true) AS channel,
        (SELECT count(*)::int FROM marketplace_notice_delivery d JOIN marketplace_notice n ON n.id = d.notice_id
         WHERE n.recipient_id = $2 AND d.channel = $3 AND d.accepted_at > statement_timestamp() - interval '1 minute') AS sending`,
      [job.organization_id, job.recipient_id, delivery.channel],
    );
    if (!permission?.channel) return save("suppressed", "channel_disabled");
    if (permission.sending >= 15) return save("retry", null);
    if (+grant.expiresAt <= Date.now()) return save("suppressed", "scope_closed");
    const result = await submitFixtureNotice(delivery, recipient.email);
    if (result.state === "retry" && delivery.attempts >= 3) return save("failed", "retry_exhausted", true);
    return save(result.state, result.reason, result.state !== "suppressed", "ref" in result ? result.ref : null);
  });
}

export async function applyFixtureSmsReceipt(noticeId: string, eventId: string, status: "delivered" | "failed") {
  if (geographicMode() !== "automatic") return;
  return transaction(async client => {
    const { rowCount } = await client.query(
      `INSERT INTO marketplace_notice_receipt(provider_event,notice_id,channel,status)
       SELECT $2,$1,'sms',$3 FROM marketplace_notice_delivery
       WHERE (notice_id,channel) = ($1,'sms') AND accepted_at IS NOT NULL
         AND EXISTS (SELECT 1 FROM marketplace_notice n JOIN supplier_opportunity g ON g.id=n.opportunity_id
           WHERE n.id=$1 AND consumer_quote_category(g.category_id))
       ON CONFLICT DO NOTHING`, [noticeId, eventId, status],
    );
    if (!rowCount) return;
    await client.query(
      `UPDATE marketplace_notice_delivery SET state = $2, reason = CASE WHEN $2 = 'failed' THEN 'provider_failed' ELSE NULL END
       WHERE (notice_id,channel) = ($1,'sms') AND (state = 'accepted' OR (state = 'failed' AND reason = 'provider_failed' AND $2 = 'delivered'))`,
      [noticeId, status],
    );
  });
}

export async function runMarketplaceDelivery() {
  if (!fixtureNoticeDeliveryEnabled()) return;
  const delivery = await leaseMarketplaceDelivery();
  if (delivery) await dispatchMarketplaceDelivery(delivery);
  if (!fixtureNoticeDeliveryEnabled()) return;
  const { rows } = await transaction(client => client.query<{ notice_id: string }>(
    `SELECT d.notice_id FROM marketplace_notice_delivery d JOIN marketplace_notice n ON n.id=d.notice_id
     JOIN supplier_opportunity g ON g.id=n.opportunity_id
     LEFT JOIN geographic_match_job j ON j.id=g.match_job_id
     WHERE consumer_quote_category(g.category_id)
       AND (j.policy IS NULL OR NOT (j.policy = ANY($1::text[])))
       AND d.channel = 'sms' AND d.state = 'accepted'
     AND accepted_at <= statement_timestamp() - interval '1 second' ORDER BY accepted_at,notice_id LIMIT 10`,
    [realWorldMatchingPolicies],
  ));
  for (const { notice_id } of rows) await applyFixtureSmsReceipt(notice_id, `fixture-delivered:${notice_id}`, "delivered");
}
