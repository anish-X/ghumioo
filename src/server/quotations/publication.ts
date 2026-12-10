import "server-only";
import type { PoolClient } from "pg";
import { z } from "zod";
import { anonymousOfferPolicy } from "@/features/quotations/customer-comparison";
import { maxQuotationVersions, quotationPrice } from "@/features/quotations/contract";
import { limitAccountOperation } from "@/server/accounts/operation-limit";
import { FoundationError, requirePlatformAccess, requireWebAuthnOversightAccess, withActor } from "@/server/auth/authorization";
import { audit } from "@/server/database/audit";
import { anonymousOfferPilotEnabled, requireOpportunityOrigin } from "@/server/opportunities/policy";
import { requestScope } from "@/server/opportunities/requests";
import { lockOrganization, parse } from "@/server/organizations/policy";
import { anonymousTerms } from "./anonymous-terms";
import { lockLiveOpportunity } from "./authorization";
import { automaticQuotationPublicationEnabled } from "./publication-policy";

export const publicationPath = "/operations/foundation/quotations";
const unavailable = () => new FoundationError("missing", "This fixture review is unavailable.");
const decisionSchema = z.enum(["publish", "hold", "reject", "unpublish"]);
type Decision = z.infer<typeof decisionSchema>;
const commandSchema = z.strictObject({
  sourceId: z.uuid(),
  version: z.number().int().min(1).max(maxQuotationVersions),
  decision: decisionSchema,
});

type AssignedQuote = {
  sourceId: string;
  organizationId: string;
  opportunityId: string;
  requestId: string;
  revision: number;
  category: "transport" | "bus-rentals";
};

type Source = {
  version: number;
  offer: unknown;
  quantity: number;
  unit: string;
  charge: string;
  validUntil: Date;
  withdrawn: boolean;
  submitterId: string;
  submissionGeneration: number | null;
  today: string;
  now: Date;
};

const assignmentJoin = `FROM anonymous_offer_reviewer a
  JOIN "user" reviewer ON reviewer.id = a.user_id AND reviewer.decision_auth_generation = a.auth_generation
  JOIN travel_request q ON (q.id, q.revision) = (a.request_id, a.request_revision)
  JOIN supplier_quotation b ON (b.request_id, b.request_revision, b.category_id) =
      (a.request_id, a.request_revision, a.category_id)`;
const assignmentFilter = `a.user_id = $1 AND a.revoked_at IS NULL AND q.customer_id <> a.user_id
  AND NOT EXISTS (
    SELECT 1 FROM organization_membership m
     WHERE m.user_id = a.user_id AND (m.status = 'active' OR m.organization_id = b.organization_id)
  )`;

export async function readPublicationQueue(headers: Headers) {
  return withActor(headers, async (client, actor) => {
    if (automaticQuotationPublicationEnabled()) throw unavailable();
    if (!anonymousOfferPilotEnabled()) {
      await requirePlatformAccess(client, actor);
      return [];
    }
    await requireWebAuthnOversightAccess(client, actor);
    const { rows } = await client.query<Pick<AssignedQuote, "sourceId" | "requestId" | "category"> & { version: number; decision: Decision | null }>(
      `SELECT b.id AS "sourceId", a.request_id AS "requestId", a.category_id AS category, latest.version,
         (SELECT d.decision FROM anonymous_offer_review d WHERE (d.source_quotation_id, d.source_version) = (b.id, latest.version)
           ORDER BY (d.decision = 'unpublish') DESC LIMIT 1) AS decision
       ${assignmentJoin}
       JOIN LATERAL (SELECT max(version) AS version FROM supplier_quotation_revision WHERE quotation_id = b.id) latest ON latest.version IS NOT NULL
       WHERE ${assignmentFilter} AND EXISTS (
         SELECT 1 FROM supplier_quotation_revision v WHERE (v.quotation_id,v.version) = (b.id,latest.version)
           AND v.submission_auth_generation IS NULL
       ) ORDER BY latest.version DESC, b.id LIMIT 50`, [actor.id],
    );
    if (!rows.length) {
      const assigned = await client.query(
        `SELECT 1 FROM anonymous_offer_reviewer a JOIN "user" u ON u.id = a.user_id
         WHERE a.user_id = $1 AND a.revoked_at IS NULL AND a.auth_generation = u.decision_auth_generation LIMIT 1`, [actor.id],
      );
      if (!assigned.rowCount) await requirePlatformAccess(client, actor);
    }
    return rows;
  });
}

async function assignedQuote(client: PoolClient, user: string, sourceId: string, lock = false) {
  const { rows: [scope] } = await client.query<AssignedQuote>(
    `SELECT b.id AS "sourceId", b.organization_id AS "organizationId", b.opportunity_id AS "opportunityId",
       a.request_id AS "requestId", a.request_revision AS revision, a.category_id AS category
     ${assignmentJoin}
     WHERE ${assignmentFilter} AND b.id = $2 ${lock ? "FOR SHARE OF a" : ""}`, [user, sourceId],
  );
  if (!scope) throw unavailable();
  return scope;
}

async function readSource(client: PoolClient, id: string, version?: number) {
  const { rows: [source] } = await client.query<Source>(
    `SELECT r.version, r.offer, r.quantity, r.unit_price_minor AS unit, r.charge_minor AS charge,
       r.valid_until AS "validUntil", r.submitted_by AS "submitterId", r.submission_auth_generation AS "submissionGeneration",
       w.version IS NOT NULL AS withdrawn, statement_timestamp() AS now,
       to_char(statement_timestamp() AT TIME ZONE 'Asia/Kathmandu', 'YYYY-MM-DD') AS today
     FROM supplier_quotation_revision r LEFT JOIN supplier_quotation_withdrawal w USING (quotation_id, version)
     WHERE r.quotation_id = $1 AND ($2::integer IS NULL OR r.version = $2) ORDER BY r.version DESC LIMIT 1`, [id, version ?? null],
  );
  if (!source || source.submissionGeneration !== null) throw unavailable();
  return source;
}

async function reviewDecision(client: PoolClient, id: string, version: number) {
  const { rows: [event] } = await client.query<{ decision: Decision }>(
    `SELECT decision FROM anonymous_offer_review WHERE (source_quotation_id, source_version) = ($1, $2)
     ORDER BY (decision = 'unpublish') DESC LIMIT 1`, [id, version],
  );
  return event?.decision ?? null;
}

export function readPublicationReview(headers: Headers, value: unknown) {
  if (!anonymousOfferPilotEnabled() || automaticQuotationPublicationEnabled()) throw unavailable();
  const sourceId = parse(z.uuid(), value);
  return withActor(headers, async (client, actor, assertSessionCurrent) => {
    await requireWebAuthnOversightAccess(client, actor);
    const scope = await assignedQuote(client, actor.id, sourceId, true);
    const org = await lockOrganization(client, scope.organizationId, "read");
    // Inactive bids remain visible only as decision metadata in the assigned queue.
    const grant = await lockLiveOpportunity(client, org, scope.opportunityId).catch((error: unknown) => {
      if (error instanceof FoundationError && error.code === "missing") return null;
      throw error;
    });
    await client.query("SELECT 1 FROM supplier_quotation WHERE id = $1 FOR SHARE", [sourceId]);
    const source = await readSource(client, sourceId);
    const decision = await reviewDecision(client, sourceId, source.version);
    const price = quotationPrice(source.quantity, Number(source.unit), Number(source.charge));
    const offer = grant && price && !source.withdrawn && source.validUntil > source.now && source.validUntil <= grant.expiresAt
      ? anonymousTerms(grant.projection, source.offer, price, source.today) : undefined;
    await assertSessionCurrent();
    return { category: scope.category, version: source.version, decision, reviewable: Boolean(grant), preview: offer && price && grant ? {
      offer, price, validUntil: source.validUntil, destinations: grant.projection.destinations,
    } : null };
  });
}

export async function reviewAnonymousOffer(headers: Headers, value: unknown) {
  if (!anonymousOfferPilotEnabled() || automaticQuotationPublicationEnabled()) throw unavailable();
  requireOpportunityOrigin(headers);
  const { sourceId, version, decision } = parse(commandSchema, value);
  return withActor(headers, async (client, actor, assertSessionCurrent) => {
    await requireWebAuthnOversightAccess(client, actor, { assurance: "recent" });
    const scope = await assignedQuote(client, actor.id, sourceId);
    const org = decision === "unpublish" ? null : await lockOrganization(client, scope.organizationId, "read");
    const grant = org ? await lockLiveOpportunity(client, org, scope.opportunityId) : null;
    if (!grant) await requestScope(client, scope.requestId, "share");
    await client.query("SELECT 1 FROM supplier_quotation WHERE id = $1 FOR UPDATE", [sourceId]);
    await assignedQuote(client, actor.id, sourceId, true);
    const source = await readSource(client, sourceId, decision === "unpublish" ? version : undefined);
    const current = await reviewDecision(client, sourceId, version);
    if (source.version !== version) throw new FoundationError("conflict", "The submitted version changed. Open the latest review.");
    if (current === decision) return { changed: false };
    if (decision === "unpublish" ? current !== "publish" : current !== null) {
      throw new FoundationError("conflict", "This version already has a review decision.");
    }
    await limitAccountOperation(client, actor.id, "anonymous_offer_review", 30, "Too many review actions. Try again in a minute.");

    if (decision === "publish") {
      const price = quotationPrice(source.quantity, Number(source.unit), Number(source.charge));
      const terms = grant && price && anonymousTerms(grant.projection, source.offer, price, source.today);
      if (!terms || !price || !grant || source.withdrawn || source.validUntil <= source.now || source.validUntil > grant.expiresAt) {
        throw new FoundationError("invalid", "This version cannot be published. Hold or reject it for supplier review.");
      }
      const { rows: [generations] } = await client.query<{ submitter: number; member: number }>(
        `SELECT u.decision_auth_generation AS submitter, m.decision_auth_generation AS member
         FROM "user" u JOIN organization_membership m ON m.user_id = u.id
         WHERE u.id = $1 AND m.organization_id = $2 AND u.status = 'active' AND u."emailVerified"
           AND m.status = 'active' AND m.role IN ('owner', 'admin') FOR SHARE OF u, m`, [source.submitterId, scope.organizationId],
      );
      if (!generations) throw unavailable();
      await assertSessionCurrent();
      await insertDecision(client, sourceId, version, decision, actor.id);
      await client.query(
        `INSERT INTO anonymous_offer (opportunity_id, request_id, request_revision, category_id, source_quotation_id)
         VALUES ($1, $2, $3, $4, $5) ON CONFLICT (source_quotation_id) DO NOTHING`,
        [scope.opportunityId, scope.requestId, scope.revision, scope.category, sourceId],
      );
      const { rowCount } = await client.query(
        `INSERT INTO anonymous_offer_version (offer_id, version, source_quotation_id, policy_version, terms,
           quantity, customer_unit_minor, customer_charge_minor, supplier_total_minor, submitter_auth_generation,
           membership_auth_generation, valid_until)
         SELECT id, $2, $1, $3, $4, $5, $6, $7, $8, $9, $10, $11
         FROM anonymous_offer WHERE source_quotation_id = $1 AND $11::timestamptz > statement_timestamp()`,
        [sourceId, version, anonymousOfferPolicy, terms, price.quantity, price.unitPriceMinor, price.chargeMinor, price.totalMinor,
          generations.submitter, generations.member, source.validUntil],
      );
      if (!rowCount) throw new FoundationError("conflict", "The offer expired during review.");
    } else {
      await assertSessionCurrent();
      await insertDecision(client, sourceId, version, decision, actor.id);
    }
    await audit(client, actor, { type: "anonymous_offer", action: decision, id: sourceId, metadata: { version, policy: anonymousOfferPolicy } });
    return { changed: true };
  });
}

function insertDecision(client: PoolClient, sourceId: string, version: number, decision: Decision, actor: string) {
  return client.query(
    `INSERT INTO anonymous_offer_review (source_quotation_id, source_version, decision, reviewer_id, policy_version)
     VALUES ($1, $2, $3, $4, $5)`, [sourceId, version, decision, actor, anonymousOfferPolicy],
  );
}
