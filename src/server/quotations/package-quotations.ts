import "server-only";
import type { PoolClient } from "pg";
import { z } from "zod";
import { packageOpportunityPolicy } from "@/features/opportunities/contract";
import { maxQuotationVersions, quotationRevisionStatus } from "@/features/quotations/contract";
import { coversPackage, packageAvailability, packageDraft, packageDraftSchema, packageTermsSchema, reviewPackage, type PackageDraft, type PackageTerms } from "@/features/quotations/package";
import { limitAccountOperation } from "@/server/accounts/operation-limit";
import { FoundationError, requireOperatorOversightAccess, withActor } from "@/server/auth/authorization";
import { requireVerifiedContacts } from "@/server/auth/contact-authorization";
import { audit } from "@/server/database/audit";
import { lockLivePackage, packageScope, packageSupplier, projectPackage } from "@/server/opportunities/packages";
import type { SupplierOpportunitySummary } from "@/server/opportunities/supplier";
import { requireOpportunityOrigin } from "@/server/opportunities/policy";
import { requestScope, unavailable } from "@/server/opportunities/requests";
import { parse, type Organization } from "@/server/organizations/policy";
import { submissionAuthority } from "./automatic-publication";
import { packageAward, packageResponse, packageSelection } from "./package-decision-state";
import { quotationStaff } from "./oversight";
import { hostedToursPackageQuotation, hostedToursQuotationPilot, writeHostedToursPackageQuotation } from "./hosted-tours-package";
import { readSupplierHostedToursResponse } from "./hosted-tours-traveller-response";
import { packageQuotationEnabled } from "./publication-policy";

const keys = { organizationId: z.uuid(), opportunityId: z.uuid() };
const edit = { editVersion: z.number().int().min(1).max(2_147_483_646) };
const commandSchema = z.discriminatedUnion("intent", [
  z.strictObject({ ...keys, intent: z.literal("start") }),
  z.strictObject({ ...keys, ...edit, intent: z.enum(["save", "review"]), draft: packageDraftSchema }),
  z.strictObject({ ...keys, ...edit, intent: z.literal("submit"), complete: z.literal(true) }),
  z.strictObject({ ...keys, ...edit, intent: z.enum(["revise", "withdraw"]), version: z.number().int().min(1).max(maxQuotationVersions) }),
]);

type Header = { draft: PackageDraft | null; review: PackageTerms | null; reviewExpiresAt: Date | null; editVersion: number; updatedAt: Date; reference: string };
type Version = {
  version: number; sourceEditVersion: number; totalMinor: number; currency: "NPR";
  availability: PackageTerms["availability"]; allocations: PackageTerms["allocations"];
  submittedAt: Date; validUntil: Date; withdrawnAt: Date | null; submissionLive: boolean;
};
type Scope = Awaited<ReturnType<typeof lockLivePackage>>;
const stale = () => new FoundationError("conflict", "This quotation changed in another session. Reload to continue from the saved version.");
const isMissing = (error: unknown) => error instanceof FoundationError && error.code === "missing";

export async function lockPackageQuotationHeader(client: PoolClient, id: string, write = false) {
  const { rows: [row] } = await client.query<Header>(
    `SELECT draft,review,review_expires_at AS "reviewExpiresAt",edit_version AS "editVersion",updated_at AS "updatedAt",public_reference AS reference
     FROM consumer_package_quotation WHERE opportunity_id=$1 ${write ? "FOR UPDATE" : "FOR SHARE"}`, [id],
  );
  return row;
}

export async function packageQuotationVersions(client: PoolClient, id: string) {
  const { rows } = await client.query<Omit<Version,"totalMinor"> & { totalMinor: string }>(
    `SELECT v.version,v.source_edit_version AS "sourceEditVersion",v.currency,v.total_minor AS "totalMinor",v.availability,v.allocations,
       v.published_at AS "submittedAt",v.valid_until AS "validUntil",w.withdrawn_at AS "withdrawnAt",
       EXISTS (SELECT 1 FROM organization_membership m JOIN "user" u ON u.id=m.user_id
         WHERE (m.organization_id,m.user_id)=(h.organization_id,v.submitted_by) AND m.status='active'
           AND m.role IN ('owner','admin') AND u.status='active' AND u."emailVerified"
           AND (u.decision_auth_generation,m.decision_auth_generation)=
             (v.submission_auth_generation,v.submission_membership_generation)) AS "submissionLive"
     FROM consumer_package_quotation_version v JOIN consumer_package_quotation h USING(opportunity_id)
     LEFT JOIN consumer_package_quotation_withdrawal w USING(opportunity_id,version)
     WHERE v.opportunity_id=$1 ORDER BY v.version DESC`, [id],
  );
  return rows.map(row => ({ ...row,totalMinor:Number(row.totalMinor) }));
}

export async function databaseClock(client: PoolClient) {
  const { rows } = await client.query<{ now: Date }>("SELECT clock_timestamp() AS now");
  return rows[0]!.now;
}

export function packageServiceTerms(terms: PackageTerms, scope: Pick<Scope,"services">) {
  return scope.services.map(({ id, category }) => ({ category, availability: terms.availability[id], allocation: terms.allocations?.[id] }));
}

export function readPackageQuotation(headers: Headers, organizationId: string, opportunityId: string) {
  const pilot = hostedToursQuotationPilot();
  if (!pilot && !packageQuotationEnabled()) return null;
  return withActor(headers, async (client, actor, assertSessionCurrent) => {
    const keysInput = parse(z.strictObject(keys), { organizationId, opportunityId });
    if (pilot) {
      const org = await packageSupplier(client,actor.id,keysInput.organizationId);
      const result = await hostedToursPackageQuotation(client,actor,org,pilot,keysInput.opportunityId);
      if (!result) throw unavailable();
      const latest = result.quote.versions[0];
      const pilotResponse = latest?.published
        ? await readSupplierHostedToursResponse(client,actor,pilot,org.id,keysInput.opportunityId,latest.version)
        : null;
      await assertSessionCurrent();
      return { ...result.quote,pilotResponse };
    }
    const { rowCount } = await client.query(
      "SELECT 1 FROM supplier_opportunity WHERE (id,organization_id,policy_version)=($1,$2,$3)",
      [keysInput.opportunityId,keysInput.organizationId,packageOpportunityPolicy],
    );
    if (!rowCount) return null;
    const org = await packageSupplier(client,actor.id,keysInput.organizationId);
    const grant = await lockLivePackage(client,org,keysInput.opportunityId);
    const quote = await lockPackageQuotationHeader(client,grant.id);
    const rows = quote ? await packageQuotationVersions(client,grant.id) : [];
    const now = await databaseClock(client);
    if (grant.expiresAt <= now) throw unavailable();
    await assertSessionCurrent();
    const award = await packageAward(client,grant.requestId);
    const latest = rows[0];
    const response = latest && !latest.withdrawnAt && latest.validUntil > now && latest.submissionLive && !award
      ? await packageResponse(client,grant.id,latest.version) : undefined;
    const accepted = award?.opportunity === grant.id ? {
      version:award.version, acceptedAt:award.acceptedAt,
      schedules:(await packageResponse(client,grant.id,award.version))?.schedules ?? null,
    } : null;
    const review = !award && quote?.review && quote.reviewExpiresAt && quote.reviewExpiresAt > now && quote.reviewExpiresAt <= grant.expiresAt
      ? { ...quote.review, services: packageServiceTerms(quote.review,grant), validUntil: quote.reviewExpiresAt } : null;
    return {
      hosted: false as const, expiresAt: grant.expiresAt, package: projectPackage(grant),
      closed:Boolean(award), accepted, response:response ? {
        outcome:response.outcome, schedules:response.schedules, requestedAt:response.requestedAt, respondedAt:response.respondedAt,
        validUntil:response.validUntil, authorityLive:response.authorityLive,
      } : null,
      editVersion: quote?.editVersion, draft: quote?.draft, updatedAt: quote?.updatedAt,
      review: review && { totalMinor: review.totalMinor, services: review.services, validUntil: review.validUntil },
      versions: rows.map((row, index) => ({
        version: row.version, totalMinor: row.totalMinor, services: packageServiceTerms(row,grant),
        validUntil: row.validUntil, submittedAt: row.submittedAt,
        status: quotationRevisionStatus(row,now,index === 0),
        published: index === 0 && !row.withdrawnAt && row.validUntil > now && row.submissionLive,
      })),
    };
  });
}

async function updateDraft(client: PoolClient, id: string, draft: PackageDraft | null, review?: PackageTerms, expiry?: Date) {
  await client.query(
    `UPDATE consumer_package_quotation SET draft=$2,review=$3,review_expires_at=$4,
      edit_version=edit_version+1,updated_at=clock_timestamp() WHERE opportunity_id=$1`,
    [id,draft,review ?? null,expiry ?? null],
  );
}

export async function writePackageQuotation(headers: Headers, input: unknown) {
  const pilot = hostedToursQuotationPilot();
  if (!pilot && !packageQuotationEnabled()) throw unavailable();
  requireOpportunityOrigin(headers);
  return withActor(headers, async (client, actor, assertSessionCurrent) => {
    const command = parse(commandSchema,input,"Check the package quotation fields.");
    const { organizationId, opportunityId, intent } = command;
    const org = await packageSupplier(client,actor.id,organizationId);
    if (pilot) {
      await writeHostedToursPackageQuotation(client,actor,org,pilot,opportunityId,command);
      await assertSessionCurrent();
      return;
    }
    const grant = await lockLivePackage(client,org,opportunityId);
    await limitAccountOperation(client,actor.id,"supplier_quotation_write",40,"Too many quotation changes. Try again in a minute.");
    const quote = await lockPackageQuotationHeader(client,grant.id,true);
    if (await packageAward(client,grant.requestId)) {
      throw new FoundationError("conflict","This package request has closed following acceptance.");
    }
    const rows = quote && ["submit","revise","withdraw"].includes(intent) ? await packageQuotationVersions(client,grant.id) : [];
    const now = await databaseClock(client);
    if (grant.expiresAt <= now) throw unavailable();
    await assertSessionCurrent();
    const record = (action: "created" | "draft_saved" | "reviewed" | "submitted" | "revised" | "withdrawn", version?: number) =>
      audit(client,actor,{ type:"consumer_package_quotation", action, id:grant.id, organizationId, metadata:version ? { version } : {} });

    if (intent === "start") {
      if (quote) return;
      const inserted = await client.query(
        `INSERT INTO consumer_package_quotation(opportunity_id,organization_id,request_id,request_revision,created_by,draft)
         VALUES ($1,$2,$3,$4,$5,$6) ON CONFLICT(opportunity_id) DO NOTHING`,
        [grant.id,org.id,grant.requestId,grant.revision,actor.id,packageDraft(grant.services)],
      );
      if (inserted.rowCount) await record("created");
      return;
    }
    if (!quote) throw unavailable();
    if (intent === "submit" && rows.some(row => row.sourceEditVersion === command.editVersion)) return;
    if (intent === "withdraw" && rows.some(row => row.version === command.version && row.withdrawnAt)) return;
    if (command.editVersion !== quote.editVersion) throw stale();

    if (intent === "save" || intent === "review") {
      if (!quote.draft) throw stale();
      if (!coversPackage(command.draft,grant.services)) throw new FoundationError("invalid","Include every service from the granted package exactly once.");
      if (intent === "save") {
        await updateDraft(client,grant.id,command.draft);
        await record("draft_saved");
        return;
      }
      const review = reviewPackage(command.draft,grant.services);
      if (typeof review === "string") throw new FoundationError("invalid",review);
      const expires = new Date(Math.min(+grant.expiresAt,+now + Number(command.draft.validityHours) * 3_600_000));
      await updateDraft(client,grant.id,command.draft,review,expires);
      await record("reviewed");
      return;
    }

    const latest = rows[0];
    if (intent === "submit") {
      await requireVerifiedContacts(client, actor);
      const version = (latest?.version ?? 0) + 1;
      if (version > maxQuotationVersions) throw new FoundationError("conflict","This opportunity has reached its quotation version limit.");
      if (!quote.draft || !quote.review || !quote.reviewExpiresAt || quote.reviewExpiresAt <= now || quote.reviewExpiresAt > grant.expiresAt) {
        throw new FoundationError("conflict","Review the draft again before submitting it.");
      }
      const reviewed = reviewPackage(parse(packageDraftSchema,quote.draft),grant.services);
      if (typeof reviewed === "string") throw new FoundationError("invalid",reviewed);
      const authority = await submissionAuthority(client,org.id,actor.id);
      if (!authority) throw unavailable();
      await assertSessionCurrent();
      const inserted = await client.query(
        `INSERT INTO consumer_package_quotation_version(opportunity_id,version,source_edit_version,currency,total_minor,
          availability,allocations,valid_until,submitted_by,submission_auth_generation,submission_membership_generation)
         SELECT $1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11 WHERE $8::timestamptz > clock_timestamp()`,
        [grant.id,version,quote.editVersion,reviewed.currency,reviewed.totalMinor,reviewed.availability,reviewed.allocations,
          quote.reviewExpiresAt,actor.id,authority.account,authority.membership],
      );
      if (!inserted.rowCount) throw new FoundationError("conflict","The review expired. Review the draft again.");
      await updateDraft(client,grant.id,null);
      await record("submitted",version);
      return;
    }

    if (!("version" in command) || !latest || latest.version !== command.version) throw stale();
    if (intent === "revise") {
      await requireVerifiedContacts(client, actor);
      if (quote.draft || latest.version === maxQuotationVersions) throw stale();
      // Submitted records keep their original terms even while a successor is being prepared.
      const terms = parse(packageTermsSchema,{ currency:latest.currency,totalMinor:latest.totalMinor,
        availability:latest.availability,allocations:latest.allocations });
      await updateDraft(client,grant.id,packageDraft(grant.services,terms));
      await record("revised",latest.version);
      return;
    }

    if (latest.validUntil <= now) throw new FoundationError("conflict","This quotation has expired.");
    await client.query(
      "INSERT INTO consumer_package_quotation_withdrawal(opportunity_id,version,withdrawn_by) VALUES ($1,$2,$3)",
      [grant.id,latest.version,actor.id],
    );
    await updateDraft(client,grant.id,quote.draft);
    await record("withdrawn",latest.version);
  });
}

// The supplier queue already holds the organization lock. Look up the exact
// live packages, then return a summary that contains no customer identifiers.
export async function packageActivity(client: PoolClient, orgId: string, actorId: string) {
  if (!packageQuotationEnabled()) return [];
  const org = await packageSupplier(client,actorId,orgId);
  const { rows } = await client.query<{ id: string }>(
    `SELECT id FROM supplier_opportunity WHERE (organization_id,policy_version)=($1,$2)
       AND revoked_at IS NULL AND expires_at>clock_timestamp() ORDER BY request_id,id`, [org.id,packageOpportunityPolicy],
  );
  const results: SupplierOpportunitySummary[] = [];
  for (const { id } of rows) {
    const scope = await lockLivePackage(client,org,id).catch(error => {
      if (isMissing(error)) return null;
      throw error;
    });
    if (!scope) continue;
    const quote = await lockPackageQuotationHeader(client,id);
    const latest = quote && (await packageQuotationVersions(client,id))[0];
    const now = await databaseClock(client);
    if (scope.expiresAt <= now) continue;
    const anchor = scope.services.find(line => line.id === scope.tourLineId)!;
    const status = latest && quotationRevisionStatus(latest,now);
    const award = await packageAward(client,scope.requestId);
    const pending = !award && latest?.submissionLive && status === "Submitted" ? await packageResponse(client,id,latest.version) : undefined;
    const packageDecision = award ? award.opportunity === id ? "Package accepted" : "Package request closed"
      : pending && !pending.outcome ? "Availability requested" : undefined;
    results.push({
      id, isPackage: true, packageDecision, projection: { ...anchor.projection, destinations:scope.destinations },
      matchingLocation:scope.start, expiresAt:scope.expiresAt, sharedAt:scope.sharedAt, unread:false, automatic:true,
      quotation: quote ? { hasDraft:!award && Boolean(quote.draft), updatedAt:quote.updatedAt, latest:latest && status && status !== "Superseded"
        ? { version:latest.version, status, validUntil:latest.validUntil, submittedAt:latest.submittedAt,
          withdrawnAt:latest.withdrawnAt, totalMinor:latest.totalMinor } : null } : null,
    });
  }
  return results;
}

type Offer = {
  reference: string; version: number; totalMinor: number; validUntil: Date;
  services: ReturnType<typeof packageServiceTerms>;
};

export function readPackageComparison(headers: Headers, value: string) {
  return withActor(headers, async (client, actor, assertSessionCurrent) => {
    if (!packageQuotationEnabled()) throw unavailable();
    const id = parse(z.uuid(),value);
    const initial = await requestScope(client,id,false,actor.id);
    if (initial.policy !== packageOpportunityPolicy) throw unavailable();
    // Acquire organizations before locking the request, in stable order.
    // Exclude draft-only headers so they cannot affect the customer's view.
    const { rows: organizations } = await client.query<Organization>(
      `SELECT o.id,o.type,o.status,o.display_name FROM organization o
       JOIN consumer_package_quotation h ON h.organization_id=o.id
       WHERE (h.request_id,h.request_revision)=($1,$2)
         AND EXISTS (SELECT 1 FROM consumer_package_quotation_version v WHERE v.opportunity_id=h.opportunity_id)
       ORDER BY o.id FOR SHARE OF o`, [id,initial.revision],
    );
    await requestScope(client,id,"share",actor.id);
    const request = await requestScope(client,id,false,actor.id);
    if (request.revision !== initial.revision || request.policy !== packageOpportunityPolicy) throw unavailable();
    const scope = await packageScope(client,id,request);
    if (!scope) throw unavailable();
    const award = await packageAward(client,id);
    const revision = request.revision;
    const selected = await packageSelection(client,id,revision);
    const eligible = new Map<string, Scope>();
    const { rows: quotes } = await client.query<{ id: string; org: string; reference: string }>(
      `SELECT opportunity_id AS id,organization_id AS org,public_reference AS reference FROM consumer_package_quotation
        WHERE (request_id,request_revision)=($1,$2) AND organization_id=ANY($3::uuid[]) ORDER BY organization_id`,
      [id,request.revision,organizations.map(org => org.id)],
    );
    for (const quote of award ? [] : quotes) {
      const org = organizations.find(org => org.id === quote.org)!;
      try {
        eligible.set(quote.id,await lockLivePackage(client,org,quote.id));
      } catch (error) {
        if (!isMissing(error)) throw error;
      }
    }
    // Lock the headers only after taking all grant locks. A published status
    // and its version are then read together with submission authority in one snapshot.
    await client.query(
      "SELECT opportunity_id FROM consumer_package_quotation WHERE opportunity_id=ANY($1::uuid[]) ORDER BY organization_id FOR SHARE",
      [quotes.map(quote => quote.id)],
    );
    const current: Offer[] = [];
    let accepted: (Offer & { acceptedAt: Date; schedules: NonNullable<Awaited<ReturnType<typeof packageResponse>>>["schedules"] }) | null = null;
    const history: { reference: string; version: number; status: "Withdrawn" | "Superseded" | "Expired" | "Unavailable" }[] = [];
    for (const quote of quotes) {
      const rows = await packageQuotationVersions(client,quote.id);
      const now = await databaseClock(client);
      const authorized = eligible.get(quote.id);
      const awarded = award?.opportunity === quote.id ? rows.find(row => row.version === award.version) : undefined;
      if (award && awarded) {
        const schedules = (await packageResponse(client,quote.id,award.version))?.schedules ?? null;
        accepted = { reference:quote.reference,version:award.version,totalMinor:awarded.totalMinor,validUntil:awarded.validUntil,
          acceptedAt:award.acceptedAt,services:packageServiceTerms(awarded,scope),schedules };
      }
      rows.forEach((row,index) => {
        if (row === awarded) return;
        const status = quotationRevisionStatus(row,now,index === 0);
        if (status === "Submitted" && authorized && authorized.expiresAt > now && row.submissionLive) {
          current.push({ reference:quote.reference, version:row.version,totalMinor:row.totalMinor,validUntil:row.validUntil,
            services:packageServiceTerms(row,scope) });
        } else {
          history.push({ reference:quote.reference,version:row.version,status:status === "Submitted" ? "Unavailable" : status });
        }
      });
    }
    await assertSessionCurrent();
    current.sort((a,b) => a.totalMinor - b.totalMinor || a.reference.localeCompare(b.reference));
    history.sort((a,b) => a.reference.localeCompare(b.reference) || b.version - a.version);
    const selectedOffer = current.find(offer => offer.reference === selected?.reference && offer.version === selected.version);
    const response = selected && selectedOffer ? await packageResponse(client,selected.opportunity,selected.version) : undefined;
    const selectedState = selected && !award ? {
      reference:selected.reference, version:selected.version,
      availability:selectedOffer ? packageAvailability(selectedOffer.services.some(line => line.availability === "conditional"),response,
        await databaseClock(client)) : "unavailable" as const,
      schedules:response?.schedules ?? null,
      validUntil:response?.validUntil && selectedOffer ? new Date(Math.min(+response.validUntil,+selectedOffer.validUntil)) : selectedOffer?.validUntil,
    } : null;
    return { package:projectPackage(scope), revision, current, history, selected:selectedState, accepted };
  });
}

export function hasAcceptedPackage(headers: Headers, requestId: string) {
  if (!packageQuotationEnabled()) return false;
  return withActor(headers,async (client,actor,assertSessionCurrent) => {
    const id = parse(z.uuid(),requestId);
    await requestScope(client,id,"share",actor.id);
    const accepted = Boolean(await packageAward(client,id));
    await assertSessionCurrent();
    return accepted;
  });
}

export function readPackageQuotationOversight(headers: Headers, requestedPage?: unknown) {
  return withActor(headers, async (client, actor, assertSessionCurrent) => {
    if (!packageQuotationEnabled()) throw unavailable();
    await requireOperatorOversightAccess(client, actor);
    if (!await quotationStaff(client,actor.id)) throw unavailable();
    const page = typeof requestedPage === "string" && /^[1-9]\d{0,4}$/.test(requestedPage) ? Number(requestedPage) : 1;
    const pageSize = 20;
    const { rows } = await client.query<{
      reference: string; organization: string; revision: number; version: number; totalMinor: string; validUntil: Date; status: string;
      services: ReturnType<typeof packageServiceTerms>;
      acceptance: Date | null; response: "confirmed" | "declined" | null; requested: Date | null;
      schedules: NonNullable<Awaited<ReturnType<typeof packageResponse>>>["schedules"];
      events: { action: string; at: Date }[];
    }>(
      `SELECT h.public_reference AS reference,o.display_name AS organization,h.request_revision AS revision,
         v.version,v.total_minor AS "totalMinor",v.valid_until AS "validUntil",
         award.accepted_at AS acceptance, response.outcome AS response,response.schedules,
         reconfirm.requested_at AS requested,
         ARRAY(SELECT jsonb_build_object('action',d.action,'at',d.occurred_at) FROM package_decision_audit d
           WHERE (d.resource_id,d.version)=(h.opportunity_id::text,v.version::text) AND d.action<>'package_decision.selected'
           ORDER BY d.occurred_at) AS events,
         (SELECT jsonb_agg(jsonb_strip_nulls(jsonb_build_object(
           'category',l.category_id,'availability',v.availability->l.line_id::text,'allocation',v.allocations->l.line_id::text
         )) ORDER BY l.position) FROM travel_request_service l
           WHERE (l.request_id,l.revision)=(h.request_id,h.request_revision)) AS services,
         CASE WHEN award.version IS NOT NULL THEN 'Accepted package'
           WHEN EXISTS (SELECT 1 FROM consumer_package_acceptance a WHERE a.request_id=h.request_id) THEN 'Package request closed'
           WHEN w.version IS NOT NULL THEN 'Withdrawn' 
           WHEN v.version<>(SELECT max(latest.version) FROM consumer_package_quotation_version latest WHERE latest.opportunity_id=h.opportunity_id) THEN 'Superseded'
           WHEN v.valid_until<=clock_timestamp() THEN 'Expired'
           WHEN (q.revision,q.status)<>(h.request_revision,'submitted') OR c.withdrawn_at IS NOT NULL
             OR g.revoked_at IS NOT NULL OR o.status<>'active' OR g.expires_at<=clock_timestamp()
             OR NOT EXISTS (SELECT 1 FROM live_geographic_grant geo WHERE geo.id=g.id)
             OR NOT EXISTS (SELECT 1 FROM consumer_package_provider p
               WHERE (p.organization_id,p.application_id,p.application_revision)=(g.organization_id,g.application_id,g.application_revision)
                 AND p.revoked_at IS NULL)
             OR NOT EXISTS (SELECT 1 FROM organization_membership m JOIN "user" u ON u.id=m.user_id
               WHERE (m.organization_id,m.user_id)=(o.id,v.submitted_by)
                 AND m.status='active' AND m.role IN ('owner','admin') AND u.status='active' AND u."emailVerified"
                 AND (u.decision_auth_generation,m.decision_auth_generation)=(v.submission_auth_generation,v.submission_membership_generation))
             THEN 'Unavailable'
           ELSE 'Published at submission' END AS status
       FROM consumer_package_quotation h JOIN consumer_package_quotation_version v USING(opportunity_id)
       JOIN organization o ON o.id=h.organization_id JOIN travel_request q ON q.id=h.request_id
       JOIN supplier_opportunity g ON g.id=h.opportunity_id
       JOIN travel_opportunity_consent c ON (c.request_id,c.revision,c.policy_version)=(h.request_id,h.request_revision,h.policy_version)
       LEFT JOIN consumer_package_quotation_withdrawal w USING(opportunity_id,version)
       LEFT JOIN consumer_package_acceptance award USING(opportunity_id,version)
       LEFT JOIN consumer_package_reconfirmation reconfirm USING(opportunity_id,version)
       LEFT JOIN consumer_package_reconfirmation_response response USING(opportunity_id,version)
       WHERE q.customer_id<>$1 AND NOT EXISTS (
         SELECT 1 FROM organization_membership m
          WHERE m.user_id=$1 AND (m.status='active' OR m.organization_id=h.organization_id)
       ) ORDER BY v.published_at DESC,h.public_reference,v.version LIMIT $2 OFFSET $3`, [actor.id,pageSize+1,(page-1)*pageSize],
    );
    await assertSessionCurrent();
    await audit(client,actor,{ type:"quotation_oversight",action:"read",id:rows[0]?.reference ?? "package-quotations",metadata:{ count:rows.length } });
    return {
      rows: rows.slice(0,pageSize).map(row => ({ ...row,totalMinor:Number(row.totalMinor) })),
      page, hasNext:rows.length > pageSize,
    };
  });
}
