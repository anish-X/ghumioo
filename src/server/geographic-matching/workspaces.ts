import "server-only";
import { consumerQuotationCategories } from "@/config/category-capabilities";
import type { PoolClient } from "pg";
import { z } from "zod";
import { FoundationError, requirePlatformAccess, requireUnconflictedOperator, withActor, type Actor } from "@/server/auth/authorization";
import { audit } from "@/server/database/audit";
import { requireOpportunityOrigin } from "@/server/opportunities/policy";
import { requestScope, unavailable } from "@/server/opportunities/requests";
import { organizationContext, organizationId, parse } from "@/server/organizations/policy";
import { readEligibleOpportunityRows } from "@/server/opportunities/supplier";
import { geographicMode } from "./policy";

export const geographicOperationsPath = "/operations/foundation/geographic-matching";

export async function hasGeographicOperator(client: PoolClient, userId: string) {
  const { rowCount } = await client.query(
    `SELECT 1 FROM geographic_fixture_operator a JOIN "user" u ON u.id = a.user_id
     WHERE a.user_id = $1 AND a.auth_generation = u.decision_auth_generation`, [userId],
  );
  return Boolean(rowCount);
}

export async function requireGeographicOperator(client: PoolClient, userId: string) {
  if (!await hasGeographicOperator(client, userId)) throw unavailable();
}

export async function readGeographicOperations(headers: Headers, run?: string) {
  return withActor(headers, async (client, actor) => {
    if (!geographicMode()) throw unavailable();
    await requireGeographicOperator(client, actor.id);
    await requirePlatformAccess(client, actor);
    await requireUnconflictedOperator(client, actor);
    const { rows: jobs } = await client.query<{
      id: string; category: string; status: string; reason: string | null; mode: string; origin: number; alternate: number;
      service: number; issued: number; skipped: number; locality: string | null; policy: string;
    }>(
      `SELECT j.id,j.category_id AS category,j.status,j.reason,j.mode,j.policy,p.locality,
        count(*) FILTER (WHERE c.anchor = 'origin')::int AS origin,
        count(*) FILTER (WHERE c.anchor = 'alternate')::int AS alternate,
        count(*) FILTER (WHERE c.anchor = 'service')::int AS service,
        count(*) FILTER (WHERE c.status = 'issued')::int AS issued,
        count(*) FILTER (WHERE c.status = 'skipped')::int AS skipped
       FROM geographic_match_job j LEFT JOIN geographic_match_candidate c ON c.job_id = j.id
       LEFT JOIN geographic_place p ON (p.place_key,p.revision) = (j.anchor_key,j.anchor_revision)
       WHERE ($1::uuid IS NULL OR j.id = $1)
       GROUP BY j.id,p.locality ORDER BY j.created_at DESC,j.id LIMIT 40`, [run === undefined ? null : parse(z.uuid(), run)],
    );
    if (run && !jobs.length) throw unavailable();
    const { rows: delivery } = await client.query<{ channel: string; state: string; count: number }>(
      `SELECT d.channel,d.state,count(*)::int FROM marketplace_notice_delivery d
       JOIN marketplace_notice n ON n.id = d.notice_id JOIN supplier_opportunity g ON g.id = n.opportunity_id
       WHERE ($1::uuid IS NULL OR g.match_job_id = $1) GROUP BY d.channel,d.state ORDER BY d.channel,d.state`, [run ?? null],
    );
    const { rows: [coverage] } = await client.query<{ approved: number; pending: number; revoked: number }>(
      `SELECT count(*) FILTER (WHERE approved_at IS NOT NULL AND revoked_at IS NULL)::int AS approved,
        count(*) FILTER (WHERE approved_at IS NULL AND revoked_at IS NULL)::int AS pending,
        count(*) FILTER (WHERE revoked_at IS NOT NULL)::int AS revoked FROM supplier_operating_location`,
    );
    const { rows: locations } = await client.query<{ id: string; locality: string; revision: number; status: string }>(
      `SELECT b.id,p.locality,b.revision,
        CASE WHEN b.revoked_at IS NOT NULL OR p.retired_at IS NOT NULL THEN 'Revoked'
          WHEN b.approved_at IS NOT NULL AND p.verified_at IS NOT NULL THEN 'Approved' ELSE 'Awaiting verification' END AS status
       FROM supplier_operating_location b JOIN geographic_place p ON (p.place_key,p.revision) = (b.place_key,b.place_revision)
       ORDER BY p.locality,b.revision,b.id LIMIT 50`,
    );
    return { jobs, delivery, coverage, locations, mode: geographicMode() };
  });
}

export function retryGeographicMatch(headers: Headers, value: unknown) {
  requireOpportunityOrigin(headers);
  return withActor(headers, async (client, actor) => {
    const mode = geographicMode();
    if (!mode) throw unavailable();
    await requireGeographicOperator(client, actor.id);
    await requirePlatformAccess(client, actor);
    await requireUnconflictedOperator(client, actor);
    const id = parse(z.uuid(), value);
    const { rowCount } = await client.query(
      `UPDATE geographic_match_job SET status = 'queued',reason = NULL,attempts = 0,next_attempt_at = statement_timestamp()
       WHERE id = $1 AND mode = $2 AND policy = 'service-50000-wgs84-fixture-v2'
         AND category_id = ANY($3::text[]) AND status = 'failed' AND deadline > statement_timestamp()`, [id, mode, consumerQuotationCategories],
    );
    if (!rowCount) throw new FoundationError("conflict", "This job is no longer eligible for retry.");
    await audit(client, actor, { type: "geographic_match", action: "retried", id });
  });
}

export function revokeFixtureLocation(headers: Headers, value: unknown) {
  requireOpportunityOrigin(headers);
  return withActor(headers, async (client, actor) => {
    if (!geographicMode()) throw unavailable();
    await requireGeographicOperator(client, actor.id);
    await requirePlatformAccess(client, actor, { assurance: "recent" });
    await requireUnconflictedOperator(client, actor);
    const id = parse(z.uuid(), value);
    const { rowCount } = await client.query(
      `UPDATE supplier_operating_location SET revoked_at = clock_timestamp() WHERE id = $1 AND revoked_at IS NULL`, [id],
    );
    if (!rowCount) throw new FoundationError("conflict", "This location is no longer eligible for revocation.");
    await client.query(
      `INSERT INTO audit_event (actor_id, action, resource_type, resource_id)
       VALUES ($1,'fixture_location.revoked','fixture_location',$2)`, [actor.id, id],
    );
  });
}

export async function readMatchProgress(headers: Headers, value: unknown) {
  return withActor(headers, async (client, actor) => {
    const id = parse(z.uuid(), value);
    const request = await requestScope(client, id, "share", actor.id);
    const current = await requestScope(client, id, false, actor.id);
    if (request.revision !== current.revision || current.status !== "submitted") return [];
    const { rows } = await client.query<{
      category: string; status: string; hasNotices: boolean; hasBids: boolean; liveGrant: boolean; locality: string | null;
    }>(
      `SELECT j.category_id AS category, j.status,p.locality,
       EXISTS (SELECT 1 FROM supplier_opportunity g JOIN marketplace_notice n ON n.opportunity_id = g.id
         JOIN live_geographic_grant geo ON geo.id = g.id WHERE g.match_job_id = j.id AND g.revoked_at IS NULL
           AND g.expires_at > statement_timestamp()) AS "hasNotices",
       EXISTS (SELECT 1 FROM supplier_opportunity g JOIN supplier_quotation b ON b.opportunity_id = g.id
         JOIN supplier_quotation_revision v ON v.quotation_id = b.id 
         JOIN live_geographic_grant geo ON geo.id = g.id WHERE g.match_job_id = j.id AND g.revoked_at IS NULL
           AND g.expires_at > statement_timestamp() AND v.valid_until > statement_timestamp()
           AND v.version = (SELECT max(version) FROM supplier_quotation_revision WHERE quotation_id = b.id)
           AND NOT EXISTS (SELECT 1 FROM supplier_quotation_withdrawal w WHERE (w.quotation_id,w.version) = (b.id,v.version))) AS "hasBids",
       EXISTS (SELECT 1 FROM supplier_opportunity g JOIN live_geographic_grant geo ON geo.id = g.id
         WHERE g.match_job_id = j.id AND g.revoked_at IS NULL AND g.expires_at > statement_timestamp()) AS "liveGrant"
       FROM geographic_match_job j JOIN "user" u ON u.id = $3
       LEFT JOIN geographic_place p ON (p.place_key,p.revision) = (j.anchor_key,j.anchor_revision)
       WHERE (j.request_id,j.request_revision) = ($1,$2) AND u.id = $3 AND j.owner_generation = u.decision_auth_generation
         AND j.category_id = ANY($4::text[]) ORDER BY j.category_id`, [id, current.revision, actor.id, consumerQuotationCategories],
    );
    return rows.map(row => ({ ...row, status: current.consent === "withdrawn" ? "suppressed" : !current.open ? "expired" : row.status }));
  });
}

export function readOperatingLocations(headers: Headers, value: unknown) {
  return withActor(headers, async (client, actor) => {
    const id = organizationId(value);
    const { org, role } = await organizationContext(client, actor, id, "read");
    if (org.type !== "supplier" || role === "member" || !geographicMode()) throw unavailable();
    const { rows } = await client.query<{
      id: string; locality: string; district: string | null; province: string | null; revision: number; status: string;
      coverage: { category: string; localities: string[]; unitCapacity: number | null; partyCapacity: number | null }[];
    }>(
      `SELECT b.id,p.locality,p.district,p.province,b.revision,
        CASE WHEN b.revoked_at IS NOT NULL OR p.retired_at IS NOT NULL THEN 'Revoked'
          WHEN b.approved_at IS NOT NULL AND p.verified_at IS NOT NULL THEN 'Verified and approved' ELSE 'Awaiting verification' END AS status,
        coalesce((SELECT jsonb_agg(jsonb_build_object(
          'category', s.category_id, 'unitCapacity', s.unit_capacity, 'partyCapacity', s.party_capacity,
          'localities', ARRAY(SELECT coalesce(place.locality, k.key) FROM unnest(s.locality_keys) AS k(key)
            LEFT JOIN geographic_place place ON place.place_key = k.key AND place.retired_at IS NULL ORDER BY 1)
        ) ORDER BY s.category_id) FROM supplier_operating_scope s
          WHERE s.location_id = b.id AND s.revoked_at IS NULL), '[]'::jsonb) AS coverage
       FROM supplier_operating_location b JOIN geographic_place p ON (p.place_key,p.revision) = (b.place_key,b.place_revision)
       WHERE b.organization_id = $1 ORDER BY p.locality,b.revision DESC,b.id LIMIT 50`, [id],
    );
    return rows;
  });
}

async function inboxScope(client: PoolClient, actor: Actor, organization: string) {
  const { org, role } = await organizationContext(client, actor, organization, "read");
  if (!geographicMode() || org.type !== "supplier" || role === "member") throw unavailable();
  return org;
}

export function readMarketplaceInbox(headers: Headers, value: unknown) {
  return withActor(headers, async (client, actor, assertSessionCurrent) => {
    const id = organizationId(value);
    await inboxScope(client, actor, id);
    const { rows } = await client.query<{ id: string; opportunityId: string; createdAt: Date; read: boolean }>(
      `SELECT n.id,n.opportunity_id AS "opportunityId",n.created_at AS "createdAt",n.read_at IS NOT NULL AS read
       FROM marketplace_notice n JOIN "user" u ON u.id = n.recipient_id
       JOIN organization_membership m ON (m.organization_id,m.user_id) = (n.organization_id,n.recipient_id)
       WHERE (n.organization_id,n.recipient_id) = ($1,$2) AND m.status = 'active' AND m.role IN ('owner','admin')
         AND (n.recipient_generation,n.membership_generation) = (u.decision_auth_generation,m.decision_auth_generation)
       ORDER BY n.created_at DESC,n.id LIMIT 50`, [id, actor.id],
    );
    const live = await readEligibleOpportunityRows(client, id, actor.id, rows.map(row => row.opportunityId));
    const open = new Set(live.rows.map(row => row.id));
    const notices = rows.map(row => ({ ...row, opportunityId: open.has(row.opportunityId) ? row.opportunityId : null }));
    const { rows: [preferences] } = await client.query<{ email: boolean; sms: boolean }>(
      `SELECT email_enabled AS email,sms_enabled AS sms FROM marketplace_notice_preference
       WHERE (organization_id,recipient_id) = ($1,$2)`, [id, actor.id],
    );
    await assertSessionCurrent();
    return { notices, preferences: preferences ?? { email: true, sms: true } };
  });
}

export function changeMarketplaceInbox(headers: Headers, orgValue: unknown, command: unknown) {
  requireOpportunityOrigin(headers);
  return withActor(headers, async (client, actor, assertSessionCurrent) => {
    const orgId = organizationId(orgValue);
    await inboxScope(client, actor, orgId);
    const input = parse(z.discriminatedUnion("kind", [
      z.strictObject({ kind: z.literal("read"), id: z.uuid() }),
      z.strictObject({ kind: z.enum(["email","sms"]), enabled: z.boolean() }),
    ]), command);
    await assertSessionCurrent();
    if (input.kind === "read") {
      await client.query(
        `UPDATE marketplace_notice n SET read_at = statement_timestamp()
         FROM "user" u,organization_membership m WHERE (n.id,n.organization_id,n.recipient_id) = ($1,$2,$3)
         AND u.id = n.recipient_id AND (m.organization_id,m.user_id) = (n.organization_id,n.recipient_id)
         AND m.status = 'active' AND m.role IN ('owner','admin')
         AND (n.recipient_generation,n.membership_generation) = (u.decision_auth_generation,m.decision_auth_generation)
         AND n.read_at IS NULL`, [input.id, orgId, actor.id],
      );
      return;
    }
    await client.query("SELECT pg_advisory_xact_lock(hashtextextended($1,5632))", [actor.id]);
    const field = input.kind === "email" ? "email_enabled" : "sms_enabled";
    await client.query(
      `INSERT INTO marketplace_notice_preference(organization_id,recipient_id,${field})
       VALUES ($1,$2,$3) ON CONFLICT (organization_id,recipient_id) DO UPDATE SET ${field} = excluded.${field}`,
      [orgId, actor.id, input.enabled],
    );
  });
}
