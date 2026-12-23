import "server-only";
import { z } from "zod";
import type { PoolClient } from "pg";
import type { DestinationId } from "@/config/destinations";
import { evaluateSupplier, projectionSchema, opportunityPolicies, type OpportunityProjection } from "@/features/opportunities/contract";
import { quotationRevisionStatus } from "@/features/quotations/contract";
import { FoundationError, withActor } from "@/server/auth/authorization";
import { requireVerifiedContacts } from "@/server/auth/contact-authorization";
import { organizationContext, organizationId, parse } from "@/server/organizations/policy";
import { hostedToursPackageQuotation, hostedToursQuotationPilot } from "@/server/quotations/hosted-tours-package";
import { packageActivity } from "@/server/quotations/package-quotations";
import { quotationScope } from "@/server/quotations/authorization";
import { testOpportunityAccessEnabled } from "./policy";
import { hostedToursIssuancePilot, hostedToursSupplierOpportunities } from "./hosted-tours-issuance";
import { liveGrantOwnerSql, projectRequestLine, requestDeadlineSql, requestProjectionColumns, unavailable, type RequestLineInput, type RequestProjectionInput } from "./requests";

type QuotationVersionSummary = {
  version: number;
  status: "Submitted" | "Expired" | "Withdrawn";
  submittedAt: Date;
  validUntil: Date;
  withdrawnAt: Date | null;
  totalMinor: number;
};

export type SupplierOpportunitySummary = {
  id: string;
  projection: OpportunityProjection;
  isPackage?: boolean;
  readOnly?: boolean;
  hosted?: boolean;
  packageDecision?: "Availability requested" | "Package accepted" | "Package request closed";
  matchingLocation?: DestinationId;
  expiresAt: Date;
  sharedAt: Date;
  unread: boolean;
  automatic: boolean;
  quotation: {
    hasDraft: boolean;
    updatedAt: Date;
    latest: QuotationVersionSummary | null;
  } | null;
};

type CurrentRow = RequestLineInput & RequestProjectionInput & {
  id: string;
  projection: unknown;
  profiles: unknown;
  expiresAt: Date;
  sharedAt: Date;
  unread: boolean;
  automatic: boolean;
  hasDraft: boolean;
  quotationUpdatedAt: Date | null;
  version: number | null;
  validUntil: Date | null;
  submittedAt: Date | null;
  withdrawnAt: Date | null;
  totalMinor: string | null;
  now: Date;
};

export function readSupplierActivity(headers: Headers, orgValue: unknown, scope?: "opportunities") {
  return withActor(headers, async (client, actor, assertSessionCurrent) => {
    const orgId = organizationId(orgValue);
    const { org, role } = await organizationContext(client, actor, orgId, "read");
    if (org.type !== "supplier" || role === "member") throw unavailable();
    const quotationPilot = hostedToursQuotationPilot();
    const pilot = scope === "opportunities" ? hostedToursIssuancePilot() : quotationPilot;
    if (pilot) {
      await requireVerifiedContacts(client, actor).catch(error => {
        if (error instanceof FoundationError && error.code === "contact_verification_required") throw unavailable();
        throw error;
      });
      const { rows, checkedAt } = await hostedToursSupplierOpportunities(client, actor, org, pilot);
      const results: SupplierOpportunitySummary[] = [];
      for (const row of rows) {
        const tour = row.package.services.find(service => service.category === "tours-experiences")!;
        const current = quotationPilot && await hostedToursPackageQuotation(client,actor,org,pilot,row.id);
        const quote = current ? current.quote : undefined;
        if (!scope && !quote?.editVersion) continue;
        const latest = quote?.versions[0];
        results.push({
          id:row.id,projection:{ ...tour,destinations:row.package.destinations },matchingLocation:row.package.start,
          expiresAt:row.expiresAt,sharedAt:row.sharedAt,isPackage:true,hosted:true,readOnly:!quote,automatic:false,unread:false,
          quotation:quote?.updatedAt ? { hasDraft:Boolean(quote.draft),updatedAt:quote.updatedAt,
            latest:latest && latest.status!=="Superseded" ? {
              version:latest.version,status:latest.status,validUntil:latest.validUntil,submittedAt:latest.submittedAt,
              withdrawnAt:latest.withdrawnAt,totalMinor:latest.totalMinor,
            } : null } : null,
        });
      }
      await assertSessionCurrent();
      return { organization:org.display_name,available:true,checkedAt,
        rows:results.sort((a,b) => +b.sharedAt - +a.sharedAt || a.id.localeCompare(b.id)) };
    }
    if (!testOpportunityAccessEnabled()) {
      return { organization: org.display_name, available: false, rows: [] as SupplierOpportunitySummary[], checkedAt: new Date() };
    }

    const rows = await readEligibleOpportunityRows(client, orgId, actor.id);
    const packages = await packageActivity(client,org.id,actor.id);
    await assertSessionCurrent();
    return { organization: org.display_name, available: true, checkedAt:rows.checkedAt,
      rows: [...rows.rows,...packages].sort((a,b) => +b.sharedAt - +a.sharedAt || a.id.localeCompare(b.id)) };
  });
}

// A read-only projection shared by the queue and inbox after tenant authorization.
// Detail routes and commands still use quotationScope and the live grant locks.
export async function readEligibleOpportunityRows(client: PoolClient, orgId: string, actorId: string, ids?: string[]) {
  if (ids?.length === 0) return { rows: [], checkedAt: new Date() };
  const { rows } = await client.query<CurrentRow>(
    `SELECT g.id, g.projection, approved.content->'profiles' AS profiles,
       ${requestProjectionColumns}, l.line_id, l.category_id, l.quantity, l.locations, l.attributes, l.matching_location, l.service_schedule,
       LEAST(g.expires_at, c.expires_at, ${requestDeadlineSql}) AS "expiresAt", g.created_at AS "sharedAt", g.match_job_id IS NOT NULL AS automatic,
       EXISTS (SELECT 1 FROM marketplace_notice n JOIN "user" u ON u.id = n.recipient_id
         JOIN organization_membership m ON (m.organization_id,m.user_id) = (n.organization_id,n.recipient_id)
         WHERE n.opportunity_id = g.id AND n.recipient_id = $3 AND n.read_at IS NULL
           AND n.expires_at > statement_timestamp() AND (n.recipient_generation,n.membership_generation) =
             (u.decision_auth_generation,m.decision_auth_generation)) AS unread,
       o.draft IS NOT NULL AS "hasDraft", o.updated_at AS "quotationUpdatedAt",
       v.version, v.submitted_at AS "submittedAt", v.valid_until AS "validUntil",
       v.total_minor AS "totalMinor", w.withdrawn_at AS "withdrawnAt", statement_timestamp() AS now
     FROM supplier_opportunity g
     JOIN supplier_profile s ON s.organization_id = g.organization_id
     JOIN travel_request q ON (q.id, q.revision) = (g.request_id, g.revision)
     JOIN "user" owner_account ON owner_account.id = q.customer_id
     JOIN travel_request_revision r ON (r.request_id, r.revision) = (q.id, q.revision)
     JOIN travel_request_service l ON l.line_id = g.service_line_id
       AND (l.request_id,l.revision,l.category_id) = (g.request_id,g.revision,g.category_id)
     JOIN travel_opportunity_consent c ON (c.request_id, c.revision, c.policy_version) = (g.request_id, g.revision, g.policy_version)
     JOIN supplier_application a ON a.id = g.application_id AND a.organization_id = g.organization_id
     JOIN supplier_application_event e ON (e.application_id, e.version, e.revision, e.action) =
       (a.id, a.version, g.application_revision, 'approve')
     JOIN supplier_application_revision approved ON (approved.application_id, approved.revision) = (a.id, e.revision)
     JOIN supplier_application_scope scope ON (scope.application_id, scope.revision, scope.kind, scope.value) =
       (a.id, e.revision, 'category', g.category_id)
     LEFT JOIN supplier_quotation o ON o.opportunity_id = g.id AND o.organization_id = g.organization_id
     LEFT JOIN LATERAL (
       SELECT version, submitted_at, valid_until, total_minor
       FROM supplier_quotation_revision WHERE quotation_id = o.id ORDER BY version DESC LIMIT 1
     ) v ON true
     LEFT JOIN supplier_quotation_withdrawal w ON (w.quotation_id, w.version) = (o.id, v.version)
     WHERE g.organization_id = $1 AND g.policy_version = ANY($2::text[]) AND ($4::uuid[] IS NULL OR g.id = ANY($4))
       AND EXISTS (SELECT 1 FROM organization_membership m WHERE m.organization_id = g.organization_id
         AND m.user_id = $3 AND m.status = 'active' AND m.role IN ('owner', 'admin'))
       AND s.verification_status = 'verified' AND s.eligibility_status = 'eligible'
       AND s.updated_at <= g.created_at
       AND a.status = 'approved' AND q.status = 'submitted'
       AND c.granted_by = q.customer_id AND ${liveGrantOwnerSql}
       AND (g.match_job_id IS NULL OR EXISTS (SELECT 1 FROM live_geographic_grant geo WHERE geo.id = g.id))
       AND g.projection->>'category' = g.category_id
       AND g.revoked_at IS NULL AND c.withdrawn_at IS NULL
       AND g.expires_at > statement_timestamp() AND c.expires_at > statement_timestamp()
       AND ${requestDeadlineSql} > statement_timestamp()
     ORDER BY g.created_at DESC, g.id`, [orgId, opportunityPolicies, actorId, ids ?? null],
  );
  return {
    checkedAt: rows[0]?.now ?? new Date(),
    rows: rows.flatMap((row): SupplierOpportunitySummary[] => {
      const projection = projectionSchema.safeParse(row.projection).data;
      const line = projectRequestLine(row, row);
      if (!projection || !line || JSON.stringify(line.projection) !== JSON.stringify(projection)) return [];
      const { eligible } = evaluateSupplier({
        approvedCategory: true, active: true, verified: true, commerciallyEligible: true, profiles: row.profiles,
      }, projection.category, projection.destinations, projection.quantity);
      if (!eligible) return [];
      const status = row.validUntil && quotationRevisionStatus({ validUntil: row.validUntil, withdrawnAt: row.withdrawnAt }, row.now);
      const latest: QuotationVersionSummary | null = row.version && row.validUntil && row.submittedAt && status && status !== "Superseded"
        ? { version: row.version, status, validUntil: row.validUntil, submittedAt: row.submittedAt,
          withdrawnAt: row.withdrawnAt, totalMinor: Number(row.totalMinor) }
        : null;
      return [{
        id: row.id, projection, matchingLocation: line.matchingLocation, expiresAt: row.expiresAt, sharedAt: row.sharedAt, unread: row.unread, automatic: row.automatic,
        quotation: row.quotationUpdatedAt ? { hasDraft: row.hasDraft, updatedAt: row.quotationUpdatedAt, latest } : null,
      }];
    }),
  };
}

export async function listSupplierOpportunities(headers: Headers, orgValue: unknown, after?: unknown) {
  const cursor = after === undefined ? undefined : parse(z.uuid(), after);
  const { organization, rows } = await readSupplierActivity(headers, orgValue, "opportunities");
  const ordered = rows.filter(({ id }) => !cursor || id > cursor).sort((a, b) => a.id.localeCompare(b.id));
  return {
    organization, hasNext: ordered.length > 20,
    rows: ordered.slice(0, 20).map(({ id, projection, expiresAt }) => ({ id, projection, expiresAt, status: "active" as const })),
  };
}

export function readSupplierOpportunity(headers: Headers, orgValue: unknown, value: unknown) {
  return withActor(headers, async (client, actor, assertSessionCurrent) => {
    const orgId = organizationId(orgValue);
    const id = parse(z.uuid(), value, "This opportunity is unavailable.");
    if (!testOpportunityAccessEnabled()) throw unavailable();
    const { organization, projection, matchingLocation, expiresAt } = await quotationScope(client, actor, orgId, id);
    await assertSessionCurrent();
    return { id, organization, projection, matchingLocation, expiresAt, status: "active" as const };
  });
}
