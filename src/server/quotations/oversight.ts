import "server-only";
import type { PoolClient } from "pg";
import { z } from "zod";
import { opportunityCategory, type OpportunityCategory } from "@/features/opportunities/contract";
import { anonymousOfferPolicy, automaticOfferPolicy, hotelOfferPolicy, tourOfferPolicy } from "@/features/quotations/customer-comparison";
import { tourBillingUnits } from "@/features/quotations/tour";
import { supportsConsumerQuotation } from "@/config/category-capabilities";
import { maxQuotationVersions, offerSchema, quotationPrice } from "@/features/quotations/contract";
import { limitAccountOperation } from "@/server/accounts/operation-limit";
import { FoundationError, requireWebAuthnOversightAccess, withActor, type Actor, type PlatformAccessOptions } from "@/server/auth/authorization";
import { audit } from "@/server/database/audit";
import { requireOpportunityOrigin } from "@/server/opportunities/policy";
import { requestScope } from "@/server/opportunities/requests";
import { lockOrganization, parse } from "@/server/organizations/policy";
import { anonymousTerms } from "./anonymous-terms";
import { recordPublicationDecision, persistPublicOffer, submissionAuthority, type PublicationDecision } from "./automatic-publication";
import { lockLiveOpportunity } from "./authorization";
import { automaticQuotationPublicationEnabled, hotelQuotationPublicationEnabled } from "./publication-policy";

const unavailable = () => new FoundationError("missing", "This quotation is unavailable.");
const stale = () => new FoundationError("conflict", "This quotation changed. Reload the submitted version before making a decision.");
const versionSchema = z.number().int().min(1).max(maxQuotationVersions);
const quoteStatus = z.enum(["submitted","superseded","withdrawn","expired"]);
const publicationStatus = z.enum(["published","held","rejected","suspended","private"]);
const staffReasons = z.enum(["policy_concern","identity_risk","material_terms"]);
const pageSize = 12;

export const quotationStatusLabels = {
  submitted: "Submitted", superseded: "Superseded", withdrawn: "Withdrawn", expired: "Expired",
} as const;

export const publicationStatusLabels = {
  published: "Published", held: "Held for review", rejected: "Correction required", suspended: "Suspended", private: "Private submission",
} as const;

export const publicationReasonLabels = {
  unsupported_terms: "Terms outside the approved disclosure policy",
  inconsistent_terms: "Service terms or capacity need correction",
  category_unavailable: "Customer publication is unavailable for this category",
  policy_concern: "Policy concern", identity_risk: "Identity risk", material_terms: "Material terms need review",
} as const;

export async function quotationStaff(client: PoolClient, id: string) {
  if (!automaticQuotationPublicationEnabled()) return;
  const { rows: [staff] } = await client.query<{ canDecide: boolean; canSuspend: boolean; generation: number }>(
    `SELECT s.can_decide AS "canDecide",s.can_suspend AS "canSuspend",s.auth_generation AS generation
     FROM quotation_fixture_staff s JOIN "user" u ON u.id = s.user_id
     WHERE s.user_id = $1 AND s.can_read AND s.revoked_at IS NULL
       AND s.auth_generation = u.decision_auth_generation AND u.status = 'active' AND u."emailVerified" FOR SHARE OF s`, [id],
  );
  return staff;
}

async function requireQuotationStaff(client: PoolClient, actor: Actor, options?: PlatformAccessOptions) {
  await requireWebAuthnOversightAccess(client, actor, options);
  const staff = await quotationStaff(client, actor.id);
  if (!staff) throw unavailable();
  return staff;
}

const conflictFree = `q.customer_id <> $1 AND NOT EXISTS (
  SELECT 1 FROM organization_membership m
   WHERE m.user_id = $1 AND (m.status = 'active' OR m.organization_id = b.organization_id)
)`;

const scopedQuotation = `FROM supplier_quotation b JOIN travel_request q ON q.id = b.request_id
  JOIN organization o ON o.id = b.organization_id`;

type Scope = { id: string; opportunityId: string; requestId: string; serviceLineId: string;
  organizationId: string; organization: string; category: OpportunityCategory; revision: number };

async function internalScope(client: PoolClient, actor: string, id: string) {
  const { rows: [scope] } = await client.query<Scope>(
    `SELECT b.id,b.opportunity_id AS "opportunityId",b.request_id AS "requestId",b.service_line_id AS "serviceLineId",
       b.request_revision AS revision,b.organization_id AS "organizationId",o.display_name AS organization,b.category_id AS category
     ${scopedQuotation} WHERE ${conflictFree} AND b.id = $2`, [actor,id],
  );
  if (!scope) throw unavailable();
  return scope;
}

const versionFrom = `JOIN supplier_quotation_revision v ON v.quotation_id = b.id
  LEFT JOIN supplier_quotation_withdrawal w ON (w.quotation_id,w.version) = (v.quotation_id,v.version)
  LEFT JOIN LATERAL (
    SELECT d.state FROM quotation_publication_event d WHERE (d.quotation_id,d.version) = (v.quotation_id,v.version)
    ORDER BY d.sequence DESC LIMIT 1
  ) decision ON true
  LEFT JOIN LATERAL (
    SELECT r.decision FROM anonymous_offer_review r WHERE (r.source_quotation_id,r.source_version) = (v.quotation_id,v.version)
    ORDER BY (r.decision = 'unpublish') DESC LIMIT 1
  ) historical ON true`;

const statuses = `CASE WHEN w.version IS NOT NULL THEN 'withdrawn'
  WHEN v.version <> (SELECT max(latest.version) FROM supplier_quotation_revision latest WHERE latest.quotation_id = b.id) THEN 'superseded'
  WHEN v.valid_until <= clock_timestamp() THEN 'expired' ELSE 'submitted' END AS status,
  CASE COALESCE(decision.state,historical.decision)
    WHEN 'published' THEN 'published' WHEN 'released' THEN 'published' WHEN 'publish' THEN 'published'
    WHEN 'held' THEN 'held' WHEN 'hold' THEN 'held' WHEN 'rejected' THEN 'rejected' WHEN 'reject' THEN 'rejected'
    WHEN 'suspended' THEN 'suspended' WHEN 'unpublish' THEN 'suspended' ELSE 'private' END AS publication`;

type QueueVersion = { version: number; status: z.infer<typeof quoteStatus>; publication: z.infer<typeof publicationStatus>;
  submittedAt: Date; validUntil: Date };

export async function quotationQueueCounts(client: PoolClient, actorId: string) {
  if (!await quotationStaff(client, actorId)) return null;
  const { rows: [counts] } = await client.query<{ held: number; private: number }>(
    `SELECT count(*) FILTER (WHERE publication = 'held')::int AS held,
            count(*) FILTER (WHERE publication = 'private')::int AS private
       FROM (SELECT ${statuses} ${scopedQuotation} ${versionFrom}
              WHERE ${conflictFree} AND consumer_quote_category(b.category_id)) versions
      WHERE status = 'submitted'`, [actorId],
  );
  return counts ?? null;
}

type QueueFilters = { request: string; category: "" | OpportunityCategory; status: "" | QueueVersion["status"];
  publication: "" | QueueVersion["publication"]; archive: "" | "1"; page: number };

const filtersSchema = z.object({
  request: z.string().trim().regex(/^[\da-f-]{0,36}$/i).optional().default(""),
  category: z.union([z.literal(""),opportunityCategory]).optional().default(""),
  status: z.union([z.literal(""),quoteStatus]).optional().default(""),
  publication: z.union([z.literal(""),publicationStatus]).optional().default(""),
  archive: z.union([z.literal(""),z.literal("1")]).optional().default(""),
  page: z.string().regex(/^[1-9]\d{0,3}$/).transform(Number).optional().default(1),
});

export function readQuotationOversight(headers: Headers, value: unknown) {
  return withActor(headers, async (client, actor, assertCurrent) => {
    await requireQuotationStaff(client, actor);
    const parsed = filtersSchema.safeParse(value);
    const filters: QueueFilters = parsed.success ? parsed.data : {request:"",category:"",status:"",publication:"",archive:"",page:1};
    const { rows } = await client.query<QueueVersion & { id: string; requestId: string; revision: number; category: OpportunityCategory; organization: string }>(
      `SELECT * FROM (
         SELECT b.id,b.request_id AS "requestId",b.request_revision AS revision,b.category_id AS category,o.display_name AS organization,
           v.version,v.submitted_at AS "submittedAt",v.valid_until AS "validUntil",${statuses}
         ${scopedQuotation} ${versionFrom}
         WHERE ${conflictFree} AND ($2 = '' OR b.request_id::text LIKE lower($2) || '%') AND ($3 = '' OR b.category_id = $3)
           AND consumer_quote_category(b.category_id) = NOT $8::boolean
       ) versions WHERE ($4 = '' OR status = $4) AND ($5 = '' OR publication = $5)
       ORDER BY "submittedAt" DESC,id,version DESC LIMIT $6 OFFSET $7`,
      [actor.id,filters.request,filters.category,filters.status,filters.publication,pageSize + 1,(filters.page - 1)*pageSize,Boolean(filters.archive)],
    );
    await assertCurrent();
    return { rows: rows.slice(0,pageSize), hasNext: rows.length > pageSize, filters, invalidFilters: !parsed.success };
  });
}

type StoredVersion = QueueVersion & {
  offer: unknown; quantity: number; unitPrice: string; charge: string; submitter: string;
  submissionAccount: number | null; submissionMembership: number | null; today: string;
};

async function exactVersions(client: PoolClient, id: string) {
  const { rows } = await client.query<StoredVersion>(
    `SELECT v.version,v.offer,v.quantity,v.unit_price_minor AS "unitPrice",v.charge_minor AS charge,
       v.submitted_by AS submitter,v.submission_auth_generation AS "submissionAccount",
       v.submission_membership_generation AS "submissionMembership",v.submitted_at AS "submittedAt",
       v.valid_until AS "validUntil",to_char(clock_timestamp() AT TIME ZONE 'Asia/Kathmandu','YYYY-MM-DD') AS today,${statuses}
     FROM supplier_quotation b ${versionFrom} WHERE b.id = $1 ORDER BY v.version DESC`, [id],
  );
  return rows;
}

async function history(client: PoolClient, id: string, version: number) {
  const { rows } = await client.query<PublicationDecision>(
    `SELECT sequence,state,reason,principal,staff_id AS "staffId",policy,occurred_at AS "occurredAt"
     FROM quotation_publication_event WHERE (quotation_id,version) = ($1,$2) ORDER BY sequence DESC`, [id,version],
  );
  return rows;
}

async function liveGrant(client: PoolClient, scope: Scope) {
  const org = await lockOrganization(client, scope.organizationId, "read");
  return lockLiveOpportunity(client, org, scope.opportunityId).catch((error: unknown) => {
    if (error instanceof FoundationError && error.code === "missing") return null;
    throw error;
  });
}

export function readInternalQuotation(headers: Headers, idInput: unknown, versionInput: number | undefined, archive = false) {
  return withActor(headers, async (client, actor, assertCurrent) => {
    const staff = await requireQuotationStaff(client, actor);
    const id = z.uuid().safeParse(idInput).data;
    if (!id) throw unavailable();
    const scope = await internalScope(client, actor.id, id);
    if (supportsConsumerQuotation(scope.category) === archive) throw unavailable();
    const grant = archive ? null : await liveGrant(client, scope);
    await client.query("SELECT 1 FROM supplier_quotation WHERE id = $1 FOR SHARE", [scope.id]);
    const versions = await exactVersions(client, scope.id);
    const source = versionInput === undefined ? versions[0] : versions.find(row => row.version === versionInput);
    if (!source) throw unavailable();
    const auditHistory = await history(client, scope.id, source.version);
    const { rows: legacyHistory } = await client.query<{ decision: string; occurredAt: Date }>(
      `SELECT decision,created_at AS "occurredAt" FROM anonymous_offer_review
       WHERE (source_quotation_id,source_version) = ($1,$2) ORDER BY created_at DESC`, [scope.id,source.version],
    );
    const price = quotationPrice(source.quantity,Number(source.unitPrice),Number(source.charge),
      tourBillingUnits(offerSchema.safeParse(source.offer).data?.tour,source.quantity));
    const terms = source.status === "submitted" && price && grant && source.validUntil <= grant.expiresAt
      ? anonymousTerms(grant.projection,source.offer,price,source.today,hotelQuotationPublicationEnabled() ? grant.hotel : undefined,grant.tour) : null;
    await assertCurrent();
    await audit(client,actor,{type:"quotation_oversight",action:"read",id:scope.id,metadata:{version:source.version}});
    return { scope, staff, archive, versions: versions.map(({version,status,publication}) => ({version,status,publication})),
      version: source.version, status: source.status, publication: source.publication, validUntil: source.validUntil,
      internal: {offer:offerSchema.safeParse(source.offer).data,price}, history:auditHistory, legacyHistory,
      preview: terms && price && grant ? {offer:terms,price,destinations:grant.projection.destinations} : null };
  });
}

const decisionSchema = z.strictObject({
  id: z.uuid(), version: versionSchema, sequence: z.number().int().nonnegative(),
  action: z.enum(["hold","reject","release","suspend"]), reason: staffReasons.nullable(),
});
const nextState = {hold:"held",reject:"rejected",release:"released",suspend:"suspended"} as const;

export function changeQuotationOversight(headers: Headers, value: unknown) {
  requireOpportunityOrigin(headers);
  return withActor(headers, async (client, actor, assertCurrent) => {
    const staff = await requireQuotationStaff(client, actor, { assurance: "recent" });
    const { id, version, sequence, action, reason } = parse(decisionSchema,value);
    if (!(action === "suspend" ? staff.canSuspend : staff.canDecide)) throw unavailable();
    if ((action === "release") !== (reason === null)) throw new FoundationError("invalid","Choose the reason for this decision.");
    const scope = await internalScope(client, actor.id, id);
    if (!supportsConsumerQuotation(scope.category)) throw unavailable();
    const grant = action === "release" ? await liveGrant(client,scope) : null;
    if (!grant) await requestScope(client,scope.requestId,"share");
    await client.query("SELECT 1 FROM supplier_quotation WHERE id = $1 FOR UPDATE", [id]);
    const [source] = await exactVersions(client,id);
    if (source?.version !== version || source.status !== "submitted") throw stale();
    const [current] = await history(client,id,version);
    const state = nextState[action];
    if (current?.sequence === sequence + 1 && current.state === state && current.reason === reason && current.staffId === actor.id) return;
    if ((current?.sequence ?? 0) !== sequence) throw stale();
    const historicalSuspend = !current && action === "suspend" && source.publication === "published";
    if (!historicalSuspend && !((current?.policy === automaticOfferPolicy || current?.policy === hotelOfferPolicy || current?.policy === tourOfferPolicy) && (
      (source.publication === "held" && (action === "reject" || action === "release"))
      || (source.publication === "published" && (action === "hold" || action === "suspend"))
    ))) throw stale();

    await limitAccountOperation(client,actor.id,"anonymous_offer_review",30,"Too many quotation decisions. Try again in a minute.");
    await assertCurrent();
    const key = { id,version,serviceLineId:scope.serviceLineId };
    const persist = () => recordPublicationDecision(client,key,sequence + 1,state,reason,{id:actor.id,generation:staff.generation},
      historicalSuspend ? anonymousOfferPolicy : current?.policy);
    if (action === "release") {
      const authority = await submissionAuthority(client,scope.organizationId,source.submitter);
      if (!authority || authority.account !== source.submissionAccount || authority.membership !== source.submissionMembership) throw unavailable();
      const price = quotationPrice(source.quantity,Number(source.unitPrice),Number(source.charge),
      tourBillingUnits(offerSchema.safeParse(source.offer).data?.tour,source.quantity));
      const policy = current?.policy;
      if (policy !== automaticOfferPolicy && policy !== hotelOfferPolicy && policy !== tourOfferPolicy) throw stale();
      const hotel = policy === hotelOfferPolicy && hotelQuotationPublicationEnabled() ? grant?.hotel : undefined;
      const terms = price && grant && anonymousTerms(grant.projection,source.offer,price,source.today,hotel,policy === tourOfferPolicy ? grant.tour : undefined);
      if (!terms || !price || !grant || source.validUntil > grant.expiresAt) {
        throw new FoundationError("invalid","These terms cannot be released. Ask the supplier for a corrected submission.");
      }
      await assertCurrent();
      await persist();
      await persistPublicOffer(client,key,scope.opportunityId,grant,authority,terms,price,source.validUntil,sequence+1,"released",policy);
    } else await persist();
    await audit(client,actor,{type:"quotation_oversight",action,id,metadata:{version,reason:reason ?? "approved_terms"}});
  });
}
