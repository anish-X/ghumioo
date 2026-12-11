import "server-only";
import type { PoolClient } from "pg";
import { z } from "zod";
import { transportClock } from "@/features/catalogue/transport/search";
import { projectionSchema } from "@/features/opportunities/contract";
import { availabilityDecisions, confirmationDateIssue, type ChosenOffer, type ChoiceStatus, type ServiceDateRange } from "@/features/quotations/acceptance";
import { offerSchema, maxQuotationVersions } from "@/features/quotations/contract";
import { serviceDate } from "@/features/travel-requests/service-schedule";
import { limitAccountOperation } from "@/server/accounts/operation-limit";
import { FoundationError, hasPlatformAccess, requireWebAuthnOversightAccess, withActor } from "@/server/auth/authorization";
import { requireVerifiedContacts } from "@/server/auth/contact-authorization";
import { operatorEnvironment } from "@/server/auth/operator-environment";
import { foundationConfig } from "@/server/database/environment";
import { lockGrantedLocations } from "@/server/geographic-matching/geography";
import { audit } from "@/server/database/audit";
import { requireOpportunityOrigin } from "@/server/opportunities/policy";
import { opportunityRevision, requestLines, requestScope } from "@/server/opportunities/requests";
import { lockOrganization, parse } from "@/server/organizations/policy";
import { lockLiveOpportunity, quotationScope } from "./authorization";
import { comparisonScope } from "./customer-comparison";
import { automaticQuotationPublicationEnabled } from "./publication-policy";

const missing = () => new FoundationError("missing", "This selection is unavailable.");
const stale = () => new FoundationError("conflict", "This offer changed or closed. Review current offers.");
const memberChoice = z.strictObject({ request: z.uuid(), choice: z.uuid() });
const chooseInput = z.strictObject({ request: z.uuid(), revision: opportunityRevision, offer: z.uuid(), version: z.number().int().min(1).max(maxQuotationVersions) });

export function fixtureAcceptanceEnabled() {
  return Boolean(foundationConfig()?.local) && automaticQuotationPublicationEnabled();
}

type ChoiceRow = {
  id: string; request: string; owner: string; revision: number; line: string; organization: string; source: string;
  offerId: string; version: number; schedule: unknown; terms: unknown; quantity: number;
  unit: number; charge: number; total: number; validUntil: Date; chosenAt: Date; closeReason: "cancelled" | "superseded" | "expired" | "unavailable" | null;
  start: string | null; end: string | null; decision: "confirmed" | "declined" | "revision_required" | null;
  responseLive: boolean; newer: boolean; acceptedAt: Date | null;
  proposedAt: Date | null; respondedAt: Date | null; closedAt: Date | null;
};

const choiceRows = `SELECT c.id,c.request_id AS request,c.customer_id AS owner,c.request_revision AS revision,c.service_line_id AS line,
  c.organization_id AS organization,c.source_quotation_id AS source,c.offer_id AS "offerId",c.offer_version AS version,c.schedule,c.terms,c.quantity,
  c.unit_minor::float8 AS unit,c.charge_minor::float8 AS charge,c.total_minor::float8 AS total,c.valid_until AS "validUntil",
  c.chosen_at AS "chosenAt",c.close_reason AS "closeReason",p.start_date::text AS start,p.end_date::text AS "end",
  d.outcome AS decision,(u.status='active' AND u."emailVerified" AND m.status='active' AND m.role IN ('owner','admin')
    AND u.decision_auth_generation=d.actor_generation AND m.decision_auth_generation=d.membership_generation) IS TRUE AS "responseLive",
  EXISTS (SELECT 1 FROM supplier_quotation_revision v WHERE v.quotation_id=c.source_quotation_id AND v.version>c.offer_version) AS newer,
  a.accepted_at AS "acceptedAt",p.proposed_at AS "proposedAt",d.responded_at AS "respondedAt",c.closed_at AS "closedAt"
  FROM consumer_offer_choice c LEFT JOIN consumer_availability_proposal p ON p.choice_id=c.id
  LEFT JOIN consumer_availability_response d ON d.choice_id=c.id LEFT JOIN "user" u ON u.id=d.actor_id
  LEFT JOIN organization_membership m ON (m.organization_id,m.user_id)=(c.organization_id,d.actor_id)
  LEFT JOIN consumer_offer_acceptance a ON a.choice_id=c.id`;

async function loadChoice(client: PoolClient, request: string, id: string, owner: string) {
  const { rows: [row] } = await client.query<ChoiceRow>(choiceRows + " WHERE (c.request_id,c.id,c.customer_id)=($1,$2,$3)", [request,id,owner]);
  if (!row) throw missing();
  return row;
}

function viewChoice(row: ChoiceRow, context: { revision: number; live: boolean; cancelled: boolean }): ChosenOffer {
  const scope = projectionSchema.safeParse(row.schedule).data;
  const offer = offerSchema.safeParse(row.terms).data;
  if (!scope || !offer) throw missing();
  const dates: ServiceDateRange | null = offer.availability.mode === "dated"
    ? { start: offer.availability.start, end: offer.availability.end ?? offer.availability.start }
    : row.start && row.end ? { start: row.start, end: row.end } : null;
  let status: ChoiceStatus = "chosen";
  if (row.closeReason) status = row.closeReason;
  else if (context.cancelled) status = "cancelled";
  else if (row.revision !== context.revision || row.newer) status = "superseded";
  else if (+row.validUntil <= Date.now() || (dates && dates.start <= transportClock().date)) status = "expired";
  else if (!context.live) status = "unavailable";
  else if (row.decision === "declined" || row.decision === "revision_required") status = row.decision;
  else if (row.decision === "confirmed" && !row.responseLive) status = "unavailable";
  else if (row.acceptedAt) status = "accepted";
  else if (offer.availability.mode === "dated" || row.decision === "confirmed") status = "ready";
  else if (dates) status = "awaiting";
  return { id: row.id, category: scope.category, scope, dates, status, acceptedAt: row.acceptedAt,
    historical: Boolean(row.closeReason) || row.revision !== context.revision,
    quotation: { id: row.offerId, version: row.version, label: `Offer ${row.offerId.slice(0,8).toUpperCase()}`,
      destinations: scope.destinations, serviceTime: scope.schedule?.time, offer, validUntil: row.validUntil,
      price: { quantity: row.quantity, unitPriceMinor: row.unit, chargeMinor: row.charge, subtotalMinor: row.total - row.charge, totalMinor: row.total } },
  };
}

function hasExactOffer(comparison: Awaited<ReturnType<typeof comparisonScope>>, offer: string, version: number) {
  return comparison.lines.some(line => line.quotations.some(current => current.id === offer && current.version === version));
}

type Target = { organization: string; opportunity: string; source: string; category: ChosenOffer["category"]; line: string };
async function findTarget(client: PoolClient, owner: string, request: string, offer: string) {
  const { rows: [target] } = await client.query<Target>(
    `SELECT b.organization_id AS organization,b.opportunity_id AS opportunity,b.id AS source,
       b.category_id AS category,b.service_line_id AS line
     FROM anonymous_offer o JOIN supplier_quotation b ON b.id=o.source_quotation_id JOIN travel_request q ON q.id=o.request_id
     WHERE (q.customer_id,q.id,o.id)=($1,$2,$3) AND consumer_quote_category(b.category_id)`,[owner,request,offer]);
  if (!target) throw missing();
  return target;
}

// Serialize with quotation revisions, request changes and eligibility changes using the existing
// organization → request → grant locks. Re-evaluate after the lock waits.
async function lockTarget(client: PoolClient, owner: string, requestId: string, target: Target, offerId: string, version: number) {
  const organization = await lockOrganization(client,target.organization,"read");
  await requestScope(client,requestId,true,owner);
  await lockLiveOpportunity(client,organization,target.opportunity);
  const source = await client.query(`SELECT 1 FROM supplier_quotation_revision v
    JOIN "user" u ON u.id=v.submitted_by JOIN organization_membership m ON (m.organization_id,m.user_id)=($3,u.id)
    WHERE (v.quotation_id,v.version)=($1,$2) FOR SHARE OF u,m`,[target.source,version,target.organization]);
  if (!source.rowCount) throw stale();
  const request = await requestScope(client,requestId,false,owner);
  const comparison = await comparisonScope(client,requestId,owner,request);
  if (!hasExactOffer(comparison,offerId,version)) throw stale();
  return request;
}

async function endChoice(client: PoolClient, id: string, reason: NonNullable<ChoiceRow["closeReason"]>) {
  await client.query("UPDATE consumer_offer_choice SET close_reason=$2,closed_at=clock_timestamp() WHERE id=$1 AND closed_at IS NULL",[id,reason]);
}

export async function readTripReview(headers: Headers, input: unknown) {
  if (!fixtureAcceptanceEnabled()) throw missing();
  return withActor(headers, async (client, actor, assertCurrent) => {
    const id = parse(z.uuid(),input);
    const review = await tripReviewForOwner(client,id,actor.id);
    await assertCurrent();
    return review;
  });
}

export async function tripReviewForOwner(client: PoolClient, id: string, owner: string) {
  const request = await requestScope(client,id,"share",owner);
  if (request.status === "draft") throw missing();
  const comparison = await comparisonScope(client,id,owner,request);
  const { rows } = await client.query<ChoiceRow>(choiceRows + " WHERE (c.request_id,c.customer_id)=($1,$2) ORDER BY c.chosen_at DESC,c.id", [id,owner]);
  const choices = rows.map(row => viewChoice(row,{revision:request.revision,cancelled:request.status === "cancelled",
    live:hasExactOffer(comparison,row.offerId,row.version)}));
  return {choices,services:comparison.lines.length,destination:request.destination,revision:request.revision};
}

export async function lockCheckoutChoices(client: PoolClient, requestId: string, owner: string, selected: string[]) {
  if (!fixtureAcceptanceEnabled()) throw missing();
  const { rows: targets } = await client.query<{ id: string; organization: string; opportunity: string }>(
    `SELECT c.id,c.organization_id AS organization,b.opportunity_id AS opportunity
     FROM consumer_offer_choice c JOIN supplier_quotation b ON b.id=c.source_quotation_id
     WHERE (c.request_id,c.customer_id)=($1,$2) AND c.id=ANY($3::uuid[])
     ORDER BY c.organization_id,b.opportunity_id,c.id`,[requestId,owner,selected],
  );
  if (targets.length !== selected.length) throw missing();
  const organizations = [...new Set(targets.map(target => target.organization))];
  await client.query("SELECT id FROM organization WHERE id=ANY($1::uuid[]) ORDER BY id FOR SHARE",[organizations]);
  const request = await requestScope(client,requestId,true,owner);
  // Batch the authority locks used by acceptance before evaluating the same
  // exact offer projection for all selected lines. Its joins recheck category,
  // consent, grant, supplier eligibility and geographic evidence after locking.
  const {rows:grants} = await client.query<{id:string; geographic:boolean}>(`
    SELECT g.id,g.match_job_id IS NOT NULL AS geographic
    FROM supplier_opportunity g JOIN supplier_profile s ON s.organization_id=g.organization_id
    JOIN supplier_application a ON a.id=g.application_id AND a.organization_id=g.organization_id
    JOIN travel_opportunity_consent c ON (c.request_id,c.revision,c.policy_version)=(g.request_id,g.revision,g.policy_version)
    WHERE g.request_id=$1 AND g.id=ANY($2::uuid[]) ORDER BY g.organization_id,g.id FOR SHARE OF g,s,a,c`,
  [requestId,targets.map(target => target.opportunity)]);
  const geography = await lockGrantedLocations(client,grants.filter(grant => grant.geographic).map(grant => grant.id));
  const lockedGrants = new Set(grants.filter(grant => !grant.geographic || geography.has(grant.id)).map(grant => grant.id));
  const available = new Set(targets.filter(target => lockedGrants.has(target.opportunity)).map(target => target.id));
  await client.query(`SELECT 1 FROM consumer_offer_choice c JOIN supplier_quotation_revision v
    ON (v.quotation_id,v.version)=(c.source_quotation_id,c.offer_version)
    JOIN "user" u ON u.id=v.submitted_by JOIN organization_membership m ON (m.organization_id,m.user_id)=(c.organization_id,u.id)
    WHERE c.id=ANY($1::uuid[]) ORDER BY u.id,m.organization_id FOR SHARE OF u,m`,[selected]);
  await client.query(`SELECT 1 FROM consumer_offer_choice c JOIN consumer_availability_response d ON d.choice_id=c.id
    JOIN "user" u ON u.id=d.actor_id JOIN organization_membership m ON (m.organization_id,m.user_id)=(c.organization_id,u.id)
    WHERE c.id=ANY($1::uuid[]) ORDER BY u.id,m.organization_id FOR SHARE OF u,m`,[selected]);
  // Re-read authority after waiting for grant, organization and actor locks.
  const current = await requestScope(client,requestId,false,owner);
  const comparison = await comparisonScope(client,requestId,owner,current);
  const {rows} = await client.query<ChoiceRow>(choiceRows + " WHERE c.id=ANY($1::uuid[])",[selected]);
  return {revision:request.revision,choices:rows.map(row => viewChoice(row,{
    revision:current.revision,cancelled:current.status === "cancelled",
    live:available.has(row.id) && hasExactOffer(comparison,row.offerId,row.version),
  }))};
}

export function chooseConsumerOffer(headers: Headers, input: unknown) {
  requireOpportunityOrigin(headers);
  if (!fixtureAcceptanceEnabled()) throw missing();
  return withActor(headers, async (client, actor, assertCurrent) => {
    const selection = parse(chooseInput,input);
    const {request:id, revision, offer, version} = selection;
    const target = await findTarget(client,actor.id,id,offer);
    const request = await lockTarget(client,actor.id,id,target,offer,version);
    if (request.revision !== revision) throw stale();
    const {rows:[existing]} = await client.query<ChoiceRow>(choiceRows + " WHERE c.service_line_id=$1 AND c.closed_at IS NULL",[target.line]);
    if (existing) {
      if (existing.offerId === offer && existing.version === version) {
        if (existing.decision === "declined" || existing.decision === "revision_required") throw stale();
        return;
      }
      throw new FoundationError("conflict","Remove the previous choice or cancel its accepted selection before choosing another offer for this service.");
    }
    const prior = await client.query(`SELECT 1 FROM consumer_offer_choice c JOIN consumer_availability_response d ON d.choice_id=c.id
      WHERE (c.offer_id,c.offer_version,c.customer_id)=($1,$2,$3) AND d.outcome IN ('declined','revision_required')`,[offer,version,actor.id]);
    if (prior.rowCount) throw stale();
    const line = (await requestLines(client,id,request)).find(item => item.id === target.line);
    if (!line?.projection) throw stale();
    await limitAccountOperation(client,actor.id,"customer_selection_write",40,"Too many choices. Try again in a minute.");
    await assertCurrent();
    const {rows:[created]} = await client.query<{id:string}>(`INSERT INTO consumer_offer_choice
       (request_id,customer_id,request_revision,service_line_id,category_id,offer_id,offer_version,source_quotation_id,organization_id,schedule)
       VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10) RETURNING id`,
      [id,actor.id,revision,target.line,target.category,offer,version,target.source,target.organization,line.projection]);
    await audit(client,actor,{type:"offer_acceptance",action:"chosen",id:created!.id});
  });
}

const changeInput = memberChoice.extend({ intent: z.enum(["cancel","accept","request_availability"]), start: serviceDate.optional(), end: serviceDate.optional() });
export function changeConsumerOffer(headers: Headers, input: unknown) {
  requireOpportunityOrigin(headers);
  if (!fixtureAcceptanceEnabled()) throw missing();
  return withActor(headers, async (client, actor, assertCurrent) => {
    const command = parse(changeInput,input);
    const {request:id,choice,intent} = command;
    const initial = await loadChoice(client,id,choice,actor.id);
    const authorization = intent === "cancel" ? await requestScope(client,id,true,actor.id)
      : await lockTarget(client,actor.id,id,await findTarget(client,actor.id,id,initial.offerId),initial.offerId,initial.version);
    const row = await loadChoice(client,id,choice,actor.id);
    if (row.closeReason) {
      if (intent === "cancel") return;
      throw stale();
    }
    const current = viewChoice(row,{revision:authorization.revision,live:intent !== "cancel",cancelled:authorization.status === "cancelled"});
    await assertCurrent();
    if (intent === "cancel") {
      await endChoice(client,choice,row.revision !== authorization.revision || row.newer ? "superseded" :
        +row.validUntil <= Date.now() ? "expired" : "cancelled");
      await audit(client,actor,{type:"offer_acceptance",action:"cancelled",id:choice});
      return;
    }
    if (intent === "accept" && current.status === "accepted") return;
    if (intent === "request_availability") {
      const {start,end} = command;
      if (current.status === "awaiting" && start === row.start && end === row.end) return;
      if (current.status !== "chosen" || !start || !end) throw stale();
      const issue = confirmationDateIssue({start,end},current.scope,current.quotation,transportClock().date);
      if (issue) throw new FoundationError("invalid",issue);
      await limitAccountOperation(client,actor.id,"customer_selection_write",40,"Too many updates. Try again in a minute.");
      await client.query("INSERT INTO consumer_availability_proposal (choice_id,start_date,end_date) VALUES ($1,$2,$3)",[choice,start,end]);
      await audit(client,actor,{type:"offer_acceptance",action:"availability_requested",id:choice});
    } else {
      await requireVerifiedContacts(client, actor);
      if (current.status !== "ready") throw stale();
      if (row.decision === "confirmed") {
        await client.query(`SELECT 1 FROM consumer_availability_response d JOIN "user" u ON u.id=d.actor_id
          JOIN organization_membership m ON (m.organization_id,m.user_id)=($2,u.id) WHERE d.choice_id=$1 FOR SHARE OF u,m`,[choice,row.organization]);
        if (!(await loadChoice(client,id,choice,actor.id)).responseLive) throw stale();
      }
      await client.query("INSERT INTO consumer_offer_acceptance (choice_id) VALUES ($1)",[choice]);
      await audit(client,actor,{type:"offer_acceptance",action:"accepted",id:choice});
    }
  });
}

export function readSupplierConfirmations(headers: Headers, org: string, opportunity: string) {
  if (!fixtureAcceptanceEnabled()) return Promise.resolve([]);
  return withActor(headers, async (client, actor, assertCurrent) => {
    const scope = await quotationScope(client,actor,org,opportunity);
    const request = await requestScope(client,scope.requestId,false);
    const comparison = await comparisonScope(client,scope.requestId,await requestOwner(client,scope.requestId),request);
    const {rows} = await client.query<ChoiceRow>(choiceRows + ` JOIN supplier_quotation b ON b.id=c.source_quotation_id
      WHERE (c.organization_id,b.opportunity_id)=($1,$2) AND (p.choice_id IS NOT NULL OR a.choice_id IS NOT NULL)
      ORDER BY c.chosen_at DESC LIMIT 25`,[org,opportunity]);
    await assertCurrent();
    return rows.map(row => viewChoice(row,{revision:request.revision,live:hasExactOffer(comparison,row.offerId,row.version),cancelled:false}))
      .map(({id,quotation,dates,status}) => ({id,version:quotation.version,dates,status}));
  });
}

async function requestOwner(client: PoolClient, id: string) {
  const {rows:[owner]} = await client.query<{id:string}>("SELECT customer_id AS id FROM travel_request WHERE id=$1",[id]);
  if (!owner) throw missing();
  return owner.id;
}

const respondInput = z.strictObject({ org:z.uuid(), opportunity:z.uuid(), choice:z.uuid(), outcome:z.enum(availabilityDecisions) });
export function respondToAvailability(headers: Headers, input: unknown) {
  requireOpportunityOrigin(headers);
  if (!fixtureAcceptanceEnabled()) throw missing();
  return withActor(headers, async (client, actor, assertCurrent) => {
    const {org,opportunity,choice,outcome} = parse(respondInput,input);
    // Lock the request exclusively before resolving the proposal, serializing responses with cancellation/acceptance.
    await lockOrganization(client,org,"read");
    const {rows:[target]} = await client.query<{request:string; owner:string}>(`SELECT c.request_id AS request,c.customer_id AS owner
      FROM consumer_offer_choice c JOIN supplier_quotation b ON b.id=c.source_quotation_id
      WHERE (c.id,c.organization_id,b.opportunity_id)=($1,$2,$3)`,[choice,org,opportunity]);
    if (!target) throw missing();
    await requestScope(client,target.request,true);
    const scope = await quotationScope(client,actor,org,opportunity);
    const row = await loadChoice(client,target.request,choice,target.owner);
    const request = await lockTarget(client,target.owner,target.request,
      {organization:org,opportunity,source:row.source,category:scope.projection.category,line:scope.serviceLineId},row.offerId,row.version);
    const current = viewChoice(row,{revision:request.revision,live:true,cancelled:false});
    if (row.decision === outcome && current.status !== "unavailable" && current.status !== "expired" && current.status !== "cancelled") return;
    if (current.status !== "awaiting") throw stale();
    if (outcome === "confirmed") {
      await requireVerifiedContacts(client, actor);
    }
    const {rows:[authority]} = await client.query<{user:number; member:number}>(`SELECT u.decision_auth_generation AS "user",m.decision_auth_generation AS member
      FROM "user" u JOIN organization_membership m ON (m.organization_id,m.user_id)=($1,u.id)
      WHERE u.id=$2 FOR SHARE OF u,m`,[org,actor.id]);
    if (!authority) throw missing();
    await assertCurrent();
    await client.query(`INSERT INTO consumer_availability_response (choice_id,outcome,actor_id,actor_generation,membership_generation)
      VALUES ($1,$2,$3,$4,$5)`,[choice,outcome,actor.id,authority.user,authority.member]);
    await audit(client,actor,{type:"offer_acceptance",action:outcome,id:choice});
  });
}

export async function hasAcceptanceOversight(headers: Headers) {
  if (!fixtureAcceptanceEnabled()) return false;
  return withActor(headers,async (client,actor) => {
    if (operatorEnvironment()?.mode === "webauthn" && !await hasPlatformAccess(client, actor)) return false;
    const result = await client.query(`SELECT 1 FROM consumer_acceptance_staff s JOIN "user" u ON u.id=s.user_id
      WHERE s.user_id=$1 AND s.revoked_at IS NULL AND s.auth_generation=u.decision_auth_generation`,[actor.id]);
    return Boolean(result.rowCount);
  });
}

export async function readAcceptanceOversight(headers: Headers, reference: unknown) {
  if (!fixtureAcceptanceEnabled()) throw missing();
  return withActor(headers,async (client,actor,assertCurrent) => {
    await requireWebAuthnOversightAccess(client, actor);
    const permission = await client.query(`SELECT 1 FROM consumer_acceptance_staff s JOIN "user" u ON u.id=s.user_id
      WHERE s.user_id=$1 AND s.revoked_at IS NULL AND s.auth_generation=u.decision_auth_generation`,[actor.id]);
    if (!permission.rowCount) throw missing();
    const search = parse(z.string().regex(/^[a-f0-9-]{0,36}$/i),reference);
    const {rows} = await client.query<ChoiceRow & {provider:string}>(choiceRows.replace("SELECT c.id","SELECT o.display_name AS provider,c.id")
      + ` JOIN organization o ON o.id=c.organization_id WHERE c.customer_id<>$1
      AND NOT EXISTS (
        SELECT 1 FROM organization_membership member
         WHERE member.user_id=$1 AND (member.status='active' OR member.organization_id=c.organization_id)
      )
      AND strpos(c.request_id::text,lower($2))>0 ORDER BY c.chosen_at DESC,c.id LIMIT 25`,[actor.id,search]);
    const byRequest = Map.groupBy(rows, row => row.request);
    const items = [];
    for (const [id, records] of byRequest) {
      const scope = await requestScope(client,id,false);
      const comparison = await comparisonScope(client,id,records[0]!.owner,scope);
      for (const row of records) {
        const outcomes = { confirmed:"Supplier confirmed dates and terms", declined:"Supplier declined availability", revision_required:"Supplier requested revised terms" };
        const events = [
          { time:row.chosenAt, label:"Offer chosen" },
          { time:row.proposedAt, label:"Exact dates proposed" },
          { time:row.respondedAt, label:row.decision ? outcomes[row.decision] : "Supplier response recorded" },
          { time:row.acceptedAt, label:"Exact terms accepted" },
          { time:row.closedAt, label:"Selection closed" },
        ].filter((event): event is {time:Date;label:string} => Boolean(event.time));
        items.push({ item:viewChoice(row,{revision:scope.revision,cancelled:scope.status === "cancelled",
          live:hasExactOffer(comparison,row.offerId,row.version)}), request:row.request, revision:row.revision,
          source:row.source, provider:row.provider, events });
      }
    }
    const livePermission = await client.query(`SELECT 1 FROM consumer_acceptance_staff s JOIN "user" u ON u.id=s.user_id
      WHERE s.user_id=$1 AND s.revoked_at IS NULL AND s.auth_generation=u.decision_auth_generation`,[actor.id]);
    if (!livePermission.rowCount) throw missing();
    await assertCurrent();
    await audit(client,actor,{type:"offer_acceptance",action:"read",id:"fixture-acceptance-queue"});
    return items;
  });
}

// This internal contract only describes accepted fixture terms. No payment allocation
// or collection authority follows from it.
export function readFixturePayableInput(headers: Headers, input: unknown) {
  if (!fixtureAcceptanceEnabled()) throw missing();
  return withActor(headers,async (client,actor,assertCurrent) => {
    const {request,choice} = parse(memberChoice,input);
    const row = await loadChoice(client,request,choice,actor.id);
    const target = await findTarget(client,actor.id,request,row.offerId);
    const authority = await lockTarget(client,actor.id,request,target,row.offerId,row.version);
    const latest = await loadChoice(client,request,choice,actor.id);
    if (latest.decision === "confirmed") {
      await client.query(`SELECT 1 FROM consumer_availability_response d JOIN "user" u ON u.id=d.actor_id
        JOIN organization_membership m ON (m.organization_id,m.user_id)=($2,u.id) WHERE d.choice_id=$1 FOR SHARE OF u,m`,[choice,row.organization]);
    }
    const selected = viewChoice(await loadChoice(client, request, choice, actor.id),{
      revision:authority.revision,cancelled:authority.status === "cancelled",live:true,
    });
    if (selected.status !== "accepted" || !selected.dates || !selected.acceptedAt) throw stale();
    await assertCurrent();
    return { acceptance:choice,request,revision:authority.revision,serviceLine:target.line,offer:row.offerId,
      version:row.version,currency:"NPR" as const, amountMinor:row.total, dates:selected.dates, validUntil:row.validUntil,
      policy:"exact-terms-fixture-v1" as const };
  });
}

export function readPendingAvailability(headers: Headers, organization: string) {
  if (!fixtureAcceptanceEnabled()) return Promise.resolve([]);
  return withActor(headers,async (client,actor,assertCurrent) => {
    const org = parse(z.uuid(),organization);
    const {rows} = await client.query<ChoiceRow & {opportunity:string}>(choiceRows.replace("SELECT c.id","SELECT b.opportunity_id AS opportunity,c.id")
       + ` JOIN supplier_quotation b ON b.id=c.source_quotation_id
       JOIN organization_membership member ON member.organization_id=c.organization_id
       WHERE (c.organization_id,member.user_id)=($1,$2) AND member.status='active' AND member.role IN ('owner','admin')
         AND p.choice_id IS NOT NULL AND d.choice_id IS NULL AND c.closed_at IS NULL
         AND c.valid_until>statement_timestamp()
       ORDER BY p.proposed_at DESC LIMIT 25`,[org,actor.id]);
    const pending = [];
    for (const row of rows) {
      try {
        await quotationScope(client,actor,org,row.opportunity);
        const scope = await requestScope(client,row.request,false);
        const comparison = await comparisonScope(client,row.request,row.owner,scope);
        const current = viewChoice(row,{revision:scope.revision,cancelled:false,live:hasExactOffer(comparison,row.offerId,row.version)});
        if (current.status === "awaiting") pending.push({ opportunity:row.opportunity,category:current.category, dates:current.dates! });
      } catch (error) {
        if (!(error instanceof FoundationError && error.code === "missing")) throw error;
      }
    }
    await assertCurrent();
    return pending;
  });
}
