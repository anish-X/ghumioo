import "server-only";
import { consumerQuotationCategories } from "@/config/category-capabilities";
import type { PoolClient } from "pg";
import { z } from "zod";
import { opportunityCategory, opportunityPolicies, testOpportunityPolicy, type OpportunityCategory } from "@/features/opportunities/contract";
import { requireGeographicOperator } from "@/server/geographic-matching/workspaces";
import { activeMatchingRuntime } from "@/server/geographic-matching/policy";
import { limitAccountOperation } from "@/server/accounts/operation-limit";
import { FoundationError, requirePlatformAccess, requireUnconflictedOperator, withActor } from "@/server/auth/authorization";
import { audit } from "@/server/database/audit";
import { lockOrganization, parse } from "@/server/organizations/policy";
import { hasAuthorizedOpportunityRecipient, matchingPageSize, supplierCandidates, supplierMatch } from "./matching";
import { requireOpportunityOrigin, requireTestOpportunityAccess, testOpportunityAccessEnabled } from "./policy";
import { liveGrantOwnerSql, lockRequestOwner, opportunityRevision, requestDeadlineSql, requestLines, requestScope, unavailable } from "./requests";

const pageSize = 20;
const offsetSchema = z.number().int().min(0).max(10_000);
const searchSchema = z.string().trim().max(100);
const eligibilitySchema = z.enum(["", "eligible", "ineligible"]);
const requestStatusSchema = z.enum(["", "submitted", "cancelled", "draft"]);
const grantStatusSchema = z.enum(["", "active", "expired", "closed", "revoked"]);
type GrantStatus = Exclude<z.infer<typeof grantStatusSchema>, "">;

export function listMatchingRequests(headers: Headers, pageOffset: unknown, filters?: { search: unknown; status: unknown }) {
  return withActor(headers, async (client, actor) => {
    await requirePlatformAccess(client, actor);
    await requireUnconflictedOperator(client, actor);
    if (!testOpportunityAccessEnabled()) return { enabled: false, requests: [], hasNext: false };
    const offset = parse(offsetSchema, pageOffset);
    const search = parse(searchSchema, filters?.search ?? "");
    const status = parse(requestStatusSchema, filters?.status ?? "");
    const { rows } = await client.query<{
      id: string; revision: number; status: string; updatedAt: Date; destination: string | null;
      lineCount: number; grantCount: number; hasConsent: boolean;
    }>(
      `SELECT q.id, q.revision, q.status, q.updated_at AS "updatedAt", r.destination_id AS destination,
         COALESCE(grants.count, 0) AS "grantCount",
         (SELECT count(*)::int FROM travel_request_service t WHERE (t.request_id, t.revision) = (q.id, q.revision)) AS "lineCount",
         q.status = 'submitted' AND ${requestDeadlineSql} > statement_timestamp()
           AND c.withdrawn_at IS NULL AND c.expires_at > statement_timestamp() AND c.request_id IS NOT NULL AS "hasConsent"
       FROM travel_request q JOIN travel_request_revision r ON (r.request_id, r.revision) = (q.id, q.revision)
       LEFT JOIN travel_opportunity_consent c ON (c.request_id, c.revision) = (q.id, q.revision) AND c.policy_version = ANY($5::text[])
       LEFT JOIN LATERAL (SELECT count(*)::int AS count FROM supplier_opportunity g WHERE g.request_id = q.id) grants ON true
       WHERE (q.status = 'submitted' OR grants.count > 0)
         AND ($3 = '' OR strpos(q.id::text, lower($3)) > 0 OR strpos(COALESCE(r.destination_id, ''), lower($3)) > 0)
         AND ($4 = '' OR q.status = $4)
       ORDER BY q.updated_at DESC, q.id LIMIT $1 OFFSET $2`, [pageSize + 1, offset, search, status, opportunityPolicies],
    );
    return { enabled: true, requests: rows.slice(0, pageSize), hasNext: rows.length > pageSize };
  });
}

const grantContext = `FROM supplier_opportunity g JOIN organization o ON o.id = g.organization_id
  JOIN supplier_profile s ON s.organization_id = g.organization_id
  JOIN travel_request q ON q.id = g.request_id
  JOIN "user" owner_account ON owner_account.id = q.customer_id
  JOIN travel_request_revision r ON (r.request_id, r.revision) = (q.id, q.revision)
  JOIN travel_opportunity_consent c ON (c.request_id, c.revision, c.policy_version) = (g.request_id, g.revision, g.policy_version)
  LEFT JOIN supplier_application a ON a.id = g.application_id AND a.organization_id = o.id AND a.status = 'approved'
  LEFT JOIN supplier_application_event e ON (e.application_id, e.version, e.revision, e.action) =
    (a.id, a.version, g.application_revision, 'approve')`;

const grantStatus = `CASE WHEN g.revoked_at IS NOT NULL THEN 'revoked'
  WHEN g.expires_at <= statement_timestamp() OR c.expires_at <= statement_timestamp() THEN 'expired'
  WHEN q.revision <> g.revision OR q.status <> 'submitted' OR c.withdrawn_at IS NOT NULL
    OR (${liveGrantOwnerSql}) IS NOT TRUE OR c.granted_by <> q.customer_id
    OR ${requestDeadlineSql} <= statement_timestamp() OR g.policy_version <> ALL($2::text[])
    OR o.status <> 'active' OR s.verification_status <> 'verified' OR s.eligibility_status <> 'eligible'
    OR (g.match_job_id IS NOT NULL AND NOT EXISTS (SELECT 1 FROM live_geographic_grant geo WHERE geo.id = g.id))
    OR s.updated_at > g.created_at OR e.application_id IS NULL OR NOT ${hasAuthorizedOpportunityRecipient} THEN 'closed'
  ELSE 'active' END`;

async function opportunityHistory(client: PoolClient, requestId: string | null, offset: number, status = "") {
  const { rows } = await client.query<{
    id: string; requestId: string; organization: string; revision: number; category: OpportunityCategory;
    createdAt: Date; expiresAt: Date; revokedAt: Date | null; status: GrantStatus;
  }>(
    `SELECT * FROM (
       SELECT g.id, g.request_id AS "requestId", o.display_name AS organization, g.revision, g.category_id AS category,
         g.created_at AS "createdAt", g.expires_at AS "expiresAt", g.revoked_at AS "revokedAt", ${grantStatus} AS status
       ${grantContext}
       WHERE ($1::uuid IS NULL OR g.request_id = $1)
     ) history
     WHERE ($3 = '' OR status = $3)
     ORDER BY "createdAt" DESC, id LIMIT $4 OFFSET $5`, [requestId, opportunityPolicies, status, pageSize + 1, offset],
  );
  return { rows: rows.slice(0, pageSize), hasNext: rows.length > pageSize };
}

export function listOpportunityHistory(headers: Headers, offset: unknown, status: unknown) {
  return withActor(headers, async (client, actor) => {
    await requirePlatformAccess(client, actor);
    await requireUnconflictedOperator(client, actor);
    if (!testOpportunityAccessEnabled()) return { enabled: false, rows: [], hasNext: false };
    return { enabled: true, ...await opportunityHistory(client, null, parse(offsetSchema, offset), parse(grantStatusSchema, status)) };
  });
}

export function reviewMatchingRequest(headers: Headers, value: unknown, selection: {
  category?: unknown; offset: unknown; historyOffset: unknown; search?: unknown; eligibility?: unknown;
}) {
  return withActor(headers, async (client, actor) => {
    await requirePlatformAccess(client, actor);
    await requireUnconflictedOperator(client, actor);
    requireTestOpportunityAccess();
    const id = parse(z.uuid(), value);
    const offset = parse(offsetSchema, selection.offset);
    const historyOffset = parse(offsetSchema, selection.historyOffset);
    const search = parse(searchSchema, selection.search ?? "");
    const eligibility = parse(eligibilitySchema, selection.eligibility ?? "");
    const request = await requestScope(client, id, false);
    if (request.status !== "submitted") {
      const { rowCount } = await client.query("SELECT 1 FROM supplier_opportunity WHERE request_id = $1 LIMIT 1", [id]);
      if (!rowCount) throw unavailable();
    }
    const lines = request.status === "submitted" ? await requestLines(client, id, request) : [];
    const category = selection.category === undefined || request.status !== "submitted" ? lines[0]?.category : parse(opportunityCategory, selection.category);
    const selected = lines.find((line) => line.category === category);
    if (category && !selected) throw unavailable();
    const candidates = selected ? await supplierCandidates(client, selected, offset, search, eligibility) : [];
    const { rows: existing } = candidates.length ? await client.query<{ organizationId: string; status: GrantStatus }>(
      `SELECT g.organization_id AS "organizationId", ${grantStatus} AS status
       ${grantContext}
       WHERE (g.request_id, g.revision, g.category_id) = ($1, $3, $4)
         AND g.organization_id = ANY($5::uuid[])`,
      [id, opportunityPolicies, request.revision, selected?.category, candidates.map((candidate) => candidate.id)],
    ) : { rows: [] };
    const { rows: history, hasNext: hasMoreHistory } = await opportunityHistory(client, id, historyOffset);
    const grants = new Map(existing.map(({ organizationId, status }) => [organizationId, status]));
    return {
      revision: request.revision, status: request.status, open: request.open, consent: request.consent, category,
      destination: request.destination, deadline: request.deadline,
      categories: lines.map(({ category }) => category),
      projection: request.open && request.consent === "granted" ? selected?.projection : undefined,
      candidates: candidates.slice(0, matchingPageSize).map((supplier) => ({ ...supplier, grantStatus: grants.get(supplier.id) })),
      hasNext: candidates.length > matchingPageSize, history, hasMoreHistory,
    };
  });
}

const grantInput = z.strictObject({ requestId: z.uuid(), organizationId: z.uuid(), revision: opportunityRevision, category: z.enum(consumerQuotationCategories) });

export function createOpportunityGrant(headers: Headers, input: unknown) {
  requireOpportunityOrigin(headers);
  return withActor(headers, async (client, actor) => {
    await requirePlatformAccess(client, actor, { assurance: "recent" });
    requireTestOpportunityAccess();
    const { requestId, organizationId, revision, category } = parse(grantInput, input);
    await requireUnconflictedOperator(client, actor, organizationId);
    const org = await lockOrganization(client, organizationId, "read");
    if (org.type !== "supplier") throw unavailable();
    const request = await requestScope(client, requestId, true);
    const selfRequest = await client.query("SELECT 1 FROM travel_request WHERE id = $1 AND customer_id = $2", [requestId, actor.id]);
    if (selfRequest.rowCount) throw new FoundationError("forbidden", "Operators cannot issue opportunities for their own travel requests.");
    if (request.revision !== revision || !request.open) throw new FoundationError("conflict", "This submitted revision is no longer open.");
    const ownerGeneration = await lockRequestOwner(client, requestId);
    const { consent } = await requestScope(client, requestId, false);
    if (consent !== "granted") throw new FoundationError("forbidden", "Current consent is required.");
    const line = (await requestLines(client, requestId, request)).find((service) => service.category === category);
    if (!line?.projection) throw new FoundationError("invalid", "This service cannot be shared under the current policy.");
    const geographic = await client.query("SELECT 1 FROM geographic_match_job WHERE service_line_id = $1", [line.id]);
    if (activeMatchingRuntime() || geographic.rowCount || request.policy !== testOpportunityPolicy) throw new FoundationError("forbidden", "This scope uses geographic jobs. Review or retry the match instead.");
    const match = await supplierMatch(client, org.id, line);
    if (!match?.eligible || !match.applicationId || !match.applicationRevision) {
      throw new FoundationError("forbidden", "This organization does not qualify for the selected service.");
    }
    const { rows: [previous] } = await client.query<{ id: string; active: boolean }>(
      `SELECT g.id, g.revoked_at IS NULL AND g.expires_at > clock_timestamp() AND s.updated_at <= g.created_at
         AND g.customer_auth_generation = $7
         AND (g.application_id, g.application_revision) = ($5, $6) AS active
       FROM supplier_opportunity g JOIN supplier_profile s ON s.organization_id = g.organization_id
       WHERE (g.organization_id, g.request_id, g.revision, g.category_id) = ($1, $2, $3, $4)`,
      [org.id, requestId, revision, category, match.applicationId, match.applicationRevision, ownerGeneration],
    );
    if (previous?.active) return previous.id;
    if (previous) throw new FoundationError("conflict", "This service already has a closed grant for this organization.");

    await limitAccountOperation(client, actor.id, "opportunity_grant", 30, "Too many grants. Try again in a minute.");
    const { rows: [grant] } = await client.query<{ id: string }>(
      `INSERT INTO supplier_opportunity (organization_id, request_id, revision, category_id, application_id, application_revision,
         policy_version, projection, created_by, created_at, expires_at)
       SELECT $1, $2, $3, $4, $5, $6, $7, $8, $9, statement_timestamp(),
         LEAST(c.expires_at, statement_timestamp() + interval '7 days')
       FROM travel_opportunity_consent c
       WHERE (c.request_id, c.revision, c.policy_version) = ($2, $3, $7)
         AND c.expires_at > statement_timestamp() AND c.withdrawn_at IS NULL
       RETURNING id`,
      [org.id, requestId, revision, category, match.applicationId, match.applicationRevision, testOpportunityPolicy, line.projection, actor.id],
    );
    if (!grant) throw new FoundationError("conflict", "Consent has expired.");
    await audit(client, actor, {
      type: "supplier_opportunity", action: "created", id: grant.id, organizationId: org.id,
      metadata: { revision, category, policy: testOpportunityPolicy },
    });
    return grant.id;
  });
}

export function revokeOpportunityGrant(headers: Headers, requestValue: unknown, grantValue: unknown) {
  requireOpportunityOrigin(headers);
  return withActor(headers, async (client, actor) => {
    await requirePlatformAccess(client, actor, { assurance: "recent" });
    requireTestOpportunityAccess();
    const requestId = parse(z.uuid(), requestValue);
    const id = parse(z.uuid(), grantValue);
    // Serialize against grant creation and prevent a stale operator form from acting on a different request.
    await requestScope(client, requestId, true);
    const { rows: [grant] } = await client.query<{ organizationId: string; revokedAt: Date | null; geographic: boolean }>(
      `SELECT organization_id AS "organizationId", revoked_at AS "revokedAt", match_job_id IS NOT NULL AS geographic FROM supplier_opportunity
       WHERE id = $1 AND request_id = $2 FOR UPDATE`, [id, requestId],
    );
    if (!grant) throw unavailable();
    await requireUnconflictedOperator(client, actor, grant.organizationId);
    if (grant.geographic) await requireGeographicOperator(client, actor.id);
    if (grant.revokedAt) return;
    await limitAccountOperation(client, actor.id, "opportunity_revoke", 30, "Too many revocations. Try again in a minute.");
    await client.query("UPDATE supplier_opportunity SET revoked_by = $2, revoked_at = clock_timestamp() WHERE id = $1", [id, actor.id]);
    await audit(client, actor, { type: "supplier_opportunity", action: "revoked", id, organizationId: grant.organizationId });
  });
}
