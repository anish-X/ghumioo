import "server-only";
import { consumerQuotationCategories } from "@/config/category-capabilities";
import type { PoolClient } from "pg";
import { projectionSchema, opportunityPolicies } from "@/features/opportunities/contract";
import type { Actor } from "@/server/auth/authorization";
import { lockGrantGeography } from "@/server/geographic-matching/geography";
import { supplierMatch } from "@/server/opportunities/matching";
import { requireTestOpportunityAccess } from "@/server/opportunities/policy";
import { liveGrantOwnerSql, lockRequestOwner, requestLines, requestScope, unavailable } from "@/server/opportunities/requests";
import { lockOrganization, type Organization } from "@/server/organizations/policy";

export async function quotationScope(client: PoolClient, actor: Actor, organizationId: string, opportunityId: string) {
  requireTestOpportunityAccess();
  const organization = await lockOrganization(client, organizationId, "read");
  if (organization.type !== "supplier" || organization.status !== "active") throw unavailable();
  const membership = await client.query(
    `SELECT 1 FROM organization_membership WHERE organization_id = $1 AND user_id = $2
     AND status = 'active' AND role IN ('owner', 'admin') FOR SHARE`, [organizationId, actor.id],
  );
  if (!membership.rowCount) throw unavailable();

  return lockLiveOpportunity(client, organization, opportunityId);
}

export async function lockLiveOpportunity(client: PoolClient, organization: Organization, opportunityId: string, requireRecipient = true) {
  const organizationId = organization.id;
  if (organization.type !== "supplier" || organization.status !== "active") throw unavailable();
  // Lock request before grant, matching the existing consent and revocation lock order.
  const { rows: [request] } = await client.query<{ id: string }>(
    `SELECT q.id FROM supplier_opportunity g JOIN travel_request q ON q.id = g.request_id
     WHERE g.id = $1 AND g.organization_id = $2 AND g.policy_version = ANY($3::text[]) AND g.category_id = ANY($4::text[]) FOR SHARE OF q`,
    [opportunityId, organizationId, opportunityPolicies, consumerQuotationCategories],
  );
  if (!request) throw unavailable();
  await lockRequestOwner(client, request.id);
  const locks = await client.query(
    `SELECT 1 FROM supplier_opportunity g
     JOIN supplier_profile s ON s.organization_id = g.organization_id
     JOIN supplier_application a ON a.id = g.application_id AND a.organization_id = g.organization_id
     JOIN travel_opportunity_consent c ON (c.request_id, c.revision, c.policy_version) = (g.request_id, g.revision, g.policy_version)
     WHERE g.id = $1 AND g.organization_id = $2 FOR SHARE OF g, s, a, c`, [opportunityId, organizationId],
  );
  if (!locks.rowCount) throw unavailable();

  const { rows: [grant] } = await client.query<{
    category: string; serviceLineId: string; requestId: string; revision: number; applicationId: string; applicationRevision: number;
    projection: unknown; expiresAt: Date; geographic: boolean;
  }>(
    `SELECT g.category_id AS category, g.service_line_id AS "serviceLineId", g.request_id AS "requestId", g.revision, g.application_id AS "applicationId",
       g.application_revision AS "applicationRevision", g.projection, LEAST(g.expires_at, c.expires_at) AS "expiresAt", g.match_job_id IS NOT NULL AS geographic
     FROM supplier_opportunity g JOIN supplier_profile s ON s.organization_id = g.organization_id
     JOIN travel_request q ON q.id = g.request_id
     JOIN "user" owner_account ON owner_account.id = q.customer_id
     JOIN travel_opportunity_consent c ON (c.request_id, c.revision, c.policy_version) = (g.request_id, g.revision, g.policy_version)
     WHERE g.id = $1 AND g.organization_id = $2 AND g.policy_version = ANY($3::text[])
       AND g.revoked_at IS NULL AND c.withdrawn_at IS NULL AND LEAST(g.expires_at, c.expires_at) > statement_timestamp()
       AND c.granted_by = q.customer_id AND ${liveGrantOwnerSql}
       AND s.updated_at <= g.created_at`, [opportunityId, organizationId, opportunityPolicies],
  );
  const projection = grant && projectionSchema.safeParse(grant.projection).data;
  if (!grant || !projection || projection.category !== grant.category || !await lockGrantGeography(client, opportunityId)) throw unavailable();
  const current = await requestScope(client, request.id, false);
  if (!current.open || current.consent !== "granted" || current.revision !== grant.revision) throw unavailable();
  const line = (await requestLines(client, request.id, current)).find(({ id }) => id === grant.serviceLineId);
  if (!line?.projection || JSON.stringify(line.projection) !== JSON.stringify(projection)) throw unavailable();
  const match = await supplierMatch(client, organizationId, projection, requireRecipient);
  if (!match?.eligible || match.applicationId !== grant.applicationId || match.applicationRevision !== grant.applicationRevision) throw unavailable();
  return { ...grant, organization: organization.display_name, projection, matchingLocation: line.matchingLocation,
    tour: projection.category === "tours-experiences" && grant.geographic && line.matchingLocation
      ? { locality: line.matchingLocation, children: line.party.children, requirements: line.attributes } : undefined,
    hotel: projection.category === "hotels-stays" && grant.geographic && line.matchingLocation
      ? { locality: line.matchingLocation, guests: line.party } : undefined,
    expiresAt: new Date(Math.min(+grant.expiresAt, +current.deadline)) };
}
