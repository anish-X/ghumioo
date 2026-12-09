import "server-only";
import { packageOpportunityPolicy } from "@/features/opportunities/contract";
import type { PoolClient } from "pg";
import { z } from "zod";
import { evaluateSupplier, opportunityCategory, projectionSchema, opportunityPolicies } from "@/features/opportunities/contract";
import { anonymousOfferPolicy, automaticOfferPolicy, hotelOfferPolicy, tourOfferPolicy, type CustomerComparisonStatus, type CustomerQuotation, type CustomerQuotationLine,
  type CustomerSelectionSummary } from "@/features/quotations/customer-comparison";
import { maxQuotationVersions, offerSchema, quotationPrice } from "@/features/quotations/contract";
import { tourBillingUnits } from "@/features/quotations/tour";
import { FoundationError, withActor } from "@/server/auth/authorization";
import { anonymousOfferPilotEnabled, requireOpportunityOrigin } from "@/server/opportunities/policy";
import { liveGrantOwnerSql, opportunityRevision, requestDeadlineSql, requestLines, requestScope } from "@/server/opportunities/requests";
import { limitAccountOperation } from "@/server/accounts/operation-limit";
import { audit } from "@/server/database/audit";
import { parse } from "@/server/organizations/policy";
import { anonymousTerms } from "./anonymous-terms";
import { automaticQuotationPublicationEnabled, hotelQuotationPublicationEnabled } from "./publication-policy";

const unavailable = () => new FoundationError("missing", "These offers are unavailable.");

type CurrentGrant = {
  category: string;
  serviceLineId: string;
  projection: unknown;
  profiles: unknown;
  offerId: string | null;
  version: number | null;
  quantity: number | null;
  terms: unknown;
  unitPrice: string | null;
  charge: string | null;
  validUntil: Date | null;
  today: string;
  sourceId: string | null;
  submitterGeneration: number | null;
  membershipGeneration: number | null;
  policy: string | null;
  publishedAt: Date | null;
  hadPublishedOffer: boolean;
};

async function currentGrants(client: PoolClient, id: string, owner: string, revision: number) {
  // Source metadata proves eligibility. Only the independently published
  // terms and customer price are selected from the publication layer.
  const { rows } = await client.query<CurrentGrant>(
    `SELECT g.category_id AS category, g.service_line_id AS "serviceLineId", g.projection, ar.content->'profiles' AS profiles,
       v.offer_id AS "offerId", v.version, v.quantity, v.terms, v.customer_unit_minor AS "unitPrice",
       v.customer_charge_minor AS charge, v.valid_until AS "validUntil", v.source_quotation_id AS "sourceId",
       v.submitter_auth_generation AS "submitterGeneration", v.membership_auth_generation AS "membershipGeneration", v.policy_version AS policy, v.published_at AS "publishedAt",
       EXISTS (SELECT 1 FROM anonymous_offer_version prior WHERE prior.offer_id = published.id
         AND prior.service_line_id = g.service_line_id AND prior.policy_version = ANY($5::text[])) AS "hadPublishedOffer",
       to_char(statement_timestamp() AT TIME ZONE 'Asia/Kathmandu', 'YYYY-MM-DD') AS today
     FROM travel_request q
     JOIN "user" owner_account ON owner_account.id = q.customer_id
     JOIN travel_request_revision r ON (r.request_id, r.revision) = (q.id, q.revision)
     JOIN travel_opportunity_consent c ON (c.request_id, c.revision) = (q.id, q.revision) AND c.policy_version = ANY($4::text[])
     JOIN supplier_opportunity g ON (g.request_id, g.revision, g.policy_version) = (c.request_id, c.revision, c.policy_version)
     JOIN organization o ON o.id = g.organization_id AND o.type = 'supplier' AND o.status = 'active'
     JOIN supplier_profile p ON p.organization_id = o.id AND p.verification_status = 'verified'
       AND p.eligibility_status = 'eligible' AND p.updated_at <= g.created_at
     JOIN supplier_application a ON a.id = g.application_id AND a.organization_id = o.id AND a.status = 'approved'
     JOIN supplier_application_event e ON (e.application_id, e.version, e.revision, e.action) = (a.id, a.version, g.application_revision, 'approve')
     JOIN supplier_application_revision ar ON (ar.application_id, ar.revision) = (e.application_id, e.revision)
     JOIN supplier_application_scope s ON (s.application_id, s.revision, s.kind, s.value) = (ar.application_id, ar.revision, 'category', g.category_id)
     LEFT JOIN anonymous_offer published ON published.opportunity_id = g.id
     LEFT JOIN LATERAL (
       SELECT publication.*
       FROM supplier_quotation_revision source
       JOIN "user" submitter ON submitter.id = source.submitted_by AND submitter.status = 'active' AND submitter."emailVerified"
       JOIN organization_membership member ON (member.organization_id, member.user_id) = (g.organization_id, source.submitted_by)
         AND member.status = 'active' AND member.role IN ('owner', 'admin')
       JOIN anonymous_offer_version publication ON (publication.offer_id, publication.version) = (published.id, source.version)
         AND (publication.submitter_auth_generation, publication.membership_auth_generation) =
             (submitter.decision_auth_generation, member.decision_auth_generation)
       WHERE source.quotation_id = published.source_quotation_id
         AND (source.service_line_id, publication.service_line_id) = (g.service_line_id,g.service_line_id)
         AND publication.policy_version = ANY($5::text[])
         AND source.version = (SELECT max(version) FROM supplier_quotation_revision WHERE quotation_id = source.quotation_id)
         AND publication.valid_until <= source.valid_until
         AND NOT EXISTS (SELECT 1 FROM supplier_quotation_withdrawal w WHERE (w.quotation_id, w.version) = (source.quotation_id, source.version))
         AND NOT EXISTS (SELECT 1 FROM anonymous_offer_review d
           WHERE (d.source_quotation_id, d.source_version, d.decision) = (source.quotation_id, source.version, 'unpublish'))
         AND COALESCE((SELECT d.state IN ('published','released') FROM quotation_publication_event d
           WHERE (d.quotation_id,d.version) = (source.quotation_id,source.version)
           ORDER BY d.sequence DESC LIMIT 1), publication.policy_version = $6)
     ) v ON v.valid_until > statement_timestamp() AND v.valid_until <= LEAST(c.expires_at, g.expires_at, ${requestDeadlineSql})
     WHERE (q.id, q.customer_id, q.revision, q.status) = ($1, $2, $3, 'submitted')
       AND ${liveGrantOwnerSql}
       AND (g.match_job_id IS NULL OR EXISTS (SELECT 1 FROM live_geographic_grant geo WHERE geo.id = g.id))
       AND ${requestDeadlineSql} > statement_timestamp()
       AND c.granted_by = q.customer_id AND c.withdrawn_at IS NULL AND c.expires_at > statement_timestamp()
       AND consumer_quote_category(g.category_id) AND g.revoked_at IS NULL AND g.expires_at > statement_timestamp()
       AND EXISTS (
         SELECT 1 FROM organization_membership m JOIN "user" u ON u.id = m.user_id
         WHERE m.organization_id = o.id AND m.role IN ('owner', 'admin') AND m.status = 'active' AND u.status = 'active' AND u."emailVerified"
       )`,
    [id, owner, revision, opportunityPolicies, [anonymousOfferPolicy,
      ...(automaticQuotationPublicationEnabled() ? [automaticOfferPolicy, tourOfferPolicy] : []),
      ...(hotelQuotationPublicationEnabled() ? [hotelOfferPolicy] : [])], anonymousOfferPolicy],
  );
  return rows;
}

type Request = Awaited<ReturnType<typeof requestScope>>;
type Preference = {
  category: string; change: number; id: string | null; version: number | null;
  legacySource: string | null; legacyCustomerGeneration: number | null;
  legacySubmitterGeneration: number | null; legacyMembershipGeneration: number | null; expired: boolean | null;
};

async function readPreferences(client: PoolClient, id: string, owner: string, revision: number) {
  const { rows } = await client.query<Preference>(
    `SELECT DISTINCT ON (category) * FROM (
       SELECT p.category_id AS category, p.change_number AS change, p.offer_id AS id, p.offer_version AS version,
         NULL::uuid AS "legacySource", NULL::integer AS "legacyCustomerGeneration",
         NULL::integer AS "legacySubmitterGeneration", NULL::integer AS "legacyMembershipGeneration",
         v.valid_until <= statement_timestamp() AS expired
       FROM customer_offer_preference p
       LEFT JOIN anonymous_offer_version v ON (v.offer_id, v.version) = (p.offer_id, p.offer_version)
       WHERE (p.request_id, p.customer_id, p.request_revision) = ($1, $2, $3)
       UNION ALL
       SELECT p.category_id, p.change_number, a.id, p.quotation_version, p.quotation_id, p.customer_auth_generation,
         p.submitter_auth_generation, p.membership_auth_generation, v.valid_until <= statement_timestamp()
       FROM customer_quotation_selection p
       LEFT JOIN anonymous_offer a ON (a.source_quotation_id, a.request_id, a.request_revision, a.category_id) =
         (p.quotation_id, p.request_id, p.request_revision, p.category_id)
       LEFT JOIN supplier_quotation_revision v ON (v.quotation_id, v.version) = (p.quotation_id, p.quotation_version)
       WHERE (p.request_id, p.customer_id, p.request_revision) = ($1, $2, $3)
     ) history ORDER BY category, change DESC`, [id, owner, revision],
  );
  const { rows: [actor] } = await client.query<{ generation: number }>(
    'SELECT decision_auth_generation AS generation FROM "user" WHERE id = $1', [owner],
  );
  if (!actor) throw unavailable();
  return { byCategory: new Map(rows.map((row) => [row.category, row])), generation: actor.generation };
}

export async function comparisonScope(client: PoolClient, id: string, owner: string, request: Request) {
  if (request.policy === packageOpportunityPolicy) throw unavailable();
  const services = await requestLines(client, id, request);
  const { byCategory, generation } = await readPreferences(client, id, owner, request.revision);
  const closed = !request.open || request.consent === "expired" || request.consent === "withdrawn";
  const canShare = !closed && request.consent === "granted";
  const grants = canShare ? await currentGrants(client, id, owner, request.revision) : [];
  const byService = Map.groupBy(grants, ({ serviceLineId }) => serviceLineId);
  let matched = false;
  const summary: CustomerSelectionSummary = { budgetMinor: request.budgetMinor, totalMinor: 0, selected: [], remaining: [], needsReview: 0 };

  const lines = services.map(({ id: serviceLineId, category, projection, quantity, matchingLocation, attributes, party }): CustomerQuotationLine => {
    const published = new Map<string, CurrentGrant>();
    const quotations: CustomerQuotation[] = [];
    let hadPublishedOffer = false;
    if (projection) for (const row of byService.get(serviceLineId) ?? []) {
      const granted = projectionSchema.safeParse(row.projection).data;
      if (!granted || JSON.stringify(granted) !== JSON.stringify(projection)) continue;
      if (!evaluateSupplier({ approvedCategory: true, active: true, verified: true,
        commerciallyEligible: true, profiles: row.profiles }, category, projection.destinations, quantity).eligible) continue;
      matched = true;
      hadPublishedOffer ||= row.hadPublishedOffer;
      if (!row.offerId || !row.version || !row.validUntil || row.quantity !== quantity) continue;
      const tour = row.policy === tourOfferPolicy && matchingLocation && category === "tours-experiences"
        ? { locality: matchingLocation, children: party.children, requirements: attributes } : undefined;
      if (row.policy === tourOfferPolicy && !tour) continue;
      const tourTerms = tour ? offerSchema.safeParse(row.terms).data?.tour : undefined;
      const price = quotationPrice(quantity, Number(row.unitPrice), Number(row.charge), tourBillingUnits(tourTerms, quantity));
      const hotel = row.policy === hotelOfferPolicy && matchingLocation
        ? { locality: matchingLocation, guests: party } : undefined;
      if ((row.policy === hotelOfferPolicy) !== (category === "hotels-stays" && Boolean(hotel))) continue;
      const offer = price && anonymousTerms(granted, row.terms, price, row.today, hotel, tour);
      if (!price || !offer) continue;
      published.set(row.offerId, row);
      quotations.push({ id: row.offerId, version: row.version, label: `Offer ${row.offerId.slice(0, 8).toUpperCase()}`,
        destinations: granted.destinations, serviceTime: granted.schedule?.time, participants: granted.schedule ? granted.travellers : undefined, price, offer, validUntil: row.validUntil, publishedAt: row.publishedAt ?? undefined });
    }
    const previous = byCategory.get(category);
    const selection: CustomerQuotationLine["selection"] = { change: previous?.change ?? 0, status: "none" };
    if (previous && (previous.id || previous.legacySource)) {
      const current = quotations.find((offer) => offer.id === previous.id);
      const source = current && published.get(current.id);
      const reconciled = !previous.legacySource || (source?.sourceId === previous.legacySource &&
        previous.legacyCustomerGeneration === generation && source.submitterGeneration === previous.legacySubmitterGeneration &&
        source.membershipGeneration === previous.legacyMembershipGeneration);
      if (current?.version === previous.version && reconciled) {
        selection.status = "selected";
        selection.offer = current;
      } else if (current && current.version !== previous.version) {
        selection.status = "revised";
        selection.updatedOfferId = current.id;
      } else {
        selection.status = previous.expired ? "expired" : "unavailable";
      }
    }
    if (selection.offer) {
      summary.selected.push({ category, offer: selection.offer });
      summary.totalMinor += selection.offer.price.totalMinor;
    } else {
      summary.remaining.push(category);
      if (selection.status !== "none") summary.needsReview++;
    }
    return { category, quantity, quotations, hadPublishedOffer, selection };
  });
  const status: CustomerComparisonStatus = closed ? "closed" : !canShare ? "consent-required" : matched ? "matching" : "awaiting-match";
  return { status, revision: request.revision, lines, count: lines.reduce((sum, line) => sum + line.quotations.length, 0), summary };
}

export async function readCustomerComparison(headers: Headers, requestId: unknown) {
  const id = z.uuid().safeParse(requestId).data;
  if (!id || !anonymousOfferPilotEnabled()) throw unavailable();
  return withActor(headers, async (client, actor, assertSessionCurrent) => {
    await requestScope(client, id, "share", actor.id);
    const request = await requestScope(client, id, false, actor.id);
    if (request.status !== "submitted") throw unavailable();
    const result = await comparisonScope(client, id, actor.id, request);
    await assertSessionCurrent();
    return result;
  });
}

const selectionCommand = z.strictObject({
  requestId: z.uuid(), revision: opportunityRevision, category: opportunityCategory,
  change: z.number().int().min(0).max(2_147_483_646),
  offer: z.strictObject({ id: z.uuid(), version: z.number().int().min(1).max(maxQuotationVersions) }).nullable(),
});

export async function changeCustomerSelection(headers: Headers, value: unknown) {
  if (!anonymousOfferPilotEnabled()) throw unavailable();
  requireOpportunityOrigin(headers);
  return withActor(headers, async (client, actor, assertSessionCurrent) => {
    const { requestId, revision, category, change, offer } = parse(selectionCommand, value);
    // Publication and quote writes share this lock. Preferences, consent and
    // replacement take it exclusively, then use a fresh statement snapshot.
    const locked = await requestScope(client, requestId, true, actor.id);
    const stale = () => new FoundationError("conflict", "This preference changed. Reload to review current offers.");
    if (locked.status !== "submitted" || locked.revision !== revision) throw stale();
    const request = await requestScope(client, requestId, false, actor.id);
    const comparison = await comparisonScope(client, requestId, actor.id, request);
    const line = comparison.lines.find((current) => current.category === category);
    if (!line) throw unavailable();
    if (line.selection.change !== change) throw stale();
    const chosen = offer && line.quotations.find(({ id, version }) => id === offer.id && version === offer.version);
    if (offer && !chosen) throw new FoundationError("conflict", "That offer is no longer available. Reload to review current offers.");
    if (!chosen && line.selection.status === "none") return { changed: false };
    if (chosen && line.selection.offer?.id === chosen.id && line.selection.offer.version === chosen.version) return { changed: false };
    await limitAccountOperation(client, actor.id, "customer_selection_write", 40, "Too many changes. Try again in a minute.");
    await assertSessionCurrent();
    await client.query(
      `INSERT INTO customer_offer_preference
       (request_id, customer_id, request_revision, category_id, change_number, offer_id, offer_version)
       VALUES ($1, $2, $3, $4, $5, $6, $7)`,
      [requestId, actor.id, revision, category, change + 1, chosen?.id ?? null, chosen?.version ?? null],
    );
    await audit(client, actor, {
      type: "customer_selection", action: chosen ? (line.selection.status === "none" ? "selected" : "changed") : "removed",
      id: requestId, metadata: { revision, category, change: change + 1 },
    });
    return { changed: true };
  });
}

const versionSchema = z.string().regex(/^[1-9]\d?$/u).transform(Number).pipe(z.number().max(maxQuotationVersions));

export async function readCustomerOffer(headers: Headers, requestId: unknown, offerId: unknown, versionValue: unknown) {
  const id = z.uuid().safeParse(offerId).data;
  const version = versionSchema.safeParse(versionValue).data;
  if (!id || !version) throw unavailable();
  const comparison = await readCustomerComparison(headers, requestId);
  for (const { category, quantity, quotations, selection } of comparison.lines) {
    const quotation = quotations.find((offer) => offer.id === id && offer.version === version);
    if (quotation) return { category, quantity, quotation, revision: comparison.revision, selection };
  }
  throw unavailable();
}

export async function canRecoverUnavailableOffer(headers: Headers, requestValue: unknown, offerValue: unknown, versionValue: unknown) {
  const requestId = z.uuid().safeParse(requestValue).data;
  const offerId = z.uuid().safeParse(offerValue).data;
  const version = versionSchema.safeParse(versionValue).data;
  if (!requestId || !offerId || !version || !anonymousOfferPilotEnabled()) return false;
  return withActor(headers, async (client, actor) => {
    const { rowCount } = await client.query(
      `SELECT 1 FROM anonymous_offer a
       JOIN travel_request q ON q.id = a.request_id
       JOIN anonymous_offer_version v ON v.offer_id = a.id
       WHERE (q.id, q.customer_id, a.id, v.version) = ($1, $2, $3, $4)`,
      [requestId, actor.id, offerId, version],
    );
    return rowCount === 1;
  });
}
