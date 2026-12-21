import "server-only";
import type { PoolClient } from "pg";
import { z } from "zod";
import { getDestination } from "@/config/destinations";
import { isRealWorldMatchingPolicy } from "@/features/geographic-matching/policy";
import { operatingScopeEligible } from "@/features/geographic-matching/eligibility";
import { distanceWithinRadius, geodesicMetres } from "@/features/geographic-matching/geodesic";
import { packageOpportunityPolicy } from "@/features/opportunities/contract";
import { attributesIssue } from "@/features/service-scope/contract";
import { draftPlaceSchema } from "@/features/travel-requests/draft";
import { withActor } from "@/server/auth/authorization";
import { branchActive, branchJoin, branchProjection, lockGrantGeography, verifiedPlace, type Branch, type Place, type ProvenanceMode } from "@/server/geographic-matching/geography";
import { packageMatchingEnabled } from "@/server/geographic-matching/policy";
import { lockOrganization, organizationId, parse, type Organization } from "@/server/organizations/policy";
import { supplierMatch } from "./matching";
import { liveGrantOwnerSql, lockRequestOwner, requestLines, requestScope, unavailable } from "./requests";

type RequestScope = Awaited<ReturnType<typeof requestScope>>;

export async function packageScope(client: PoolClient, id: string, request: RequestScope) {
  const { rows: [scope] } = await client.query<{ tour_line_id: string }>(
    `SELECT tour_line_id FROM consumer_package_scope WHERE (request_id,revision)=($1,$2)`, [id,request.revision],
  );
  if (scope) return packageItinerary(client, id, request, scope.tour_line_id);
}

export async function packageItinerary(client: PoolClient, id: string, request: RequestScope, tourLineId: string) {
  const start = getDestination(request.start ?? "")?.id;
  const destination = getDestination(request.destination ?? "")?.id;
  if (!start || !destination || request.policy !== packageOpportunityPolicy) return;
  const { rows: [scope] } = await client.query<{ line_count: number; additional: unknown; stops: (string | null)[] }>(
    `SELECT r.preferences->'additionalDestinations' AS additional,
      (SELECT count(*)::int FROM travel_request_service l WHERE (l.request_id,l.revision)=(r.request_id,r.revision)) AS line_count,
      ARRAY(SELECT location_id FROM travel_request_stop t WHERE (t.request_id,t.revision)=(r.request_id,r.revision) ORDER BY position) AS stops
     FROM travel_request_revision r WHERE (r.request_id,r.revision)=($1,$2)`, [id,request.revision],
  );
  if (!scope) return;
  const additional = scope.additional === null ? [] : z.array(draftPlaceSchema).max(8).safeParse(scope.additional).data;
  if (!additional) return;
  const tripPlaces = [...scope.stops, ...additional.map(place => place.custom ? null : place.known)]
    .map(key => getDestination(key ?? "")?.id);
  if (tripPlaces.some(place => place === undefined)) return;

  const lines = await requestLines(client,id,request);
  const services = lines.flatMap(line => line.projection && line.matchingLocation && !attributesIssue(line.category,"request",line.attributes)
    ? [{ ...line, projection: line.projection, matchingLocation: line.matchingLocation }] : []);
  if (services.length !== scope.line_count || !services.some(line => line.id === tourLineId && line.category === "tours-experiences")) return;
  const destinations = [...new Set([destination, ...tripPlaces.filter(place => place !== undefined),
    ...services.flatMap(line => line.destinations)])];
  return { start, destinations, services, tourLineId };
}

type PackageScope = NonNullable<Awaited<ReturnType<typeof packageScope>>>;

function packageBranchEligible(service: PackageScope["services"][number], branch: Branch) {
  if (branch.unitCapacity === null || branch.partyCapacity === null ||
      !operatingScopeEligible(service.projection,service.attributes,branch)) return false;
  const requirements = { ...service.attributes };
  const hours = service.projection.schedule?.hours;
  if (hours) requirements.hours = Math.max(hours,Number(requirements.hours ?? 0));
  return Object.entries(requirements).every(([key,value]) => {
    if (key === "capacity" || value === "Any time") return true;
    if (typeof value === "number") return branch.capabilities.some(capability =>
      capability.startsWith(`${key}:`) && Number(capability.slice(key.length + 1)) >= value);
    return (Array.isArray(value) ? value : [value]).every(option => branch.capabilities.includes(`${key}:${option}`));
  });
}

export async function packageProviderMatch(
  client: PoolClient,
  scope: PackageScope,
  candidate: { organizationId: string; locationId: string },
  anchor: Place,
  cutoff: Date,
  lock: boolean,
  provenanceMode: ProvenanceMode = "any",
) {
  const categories = scope.services.map(line => line.category);
  const { rows: [review] } = await client.query<{ applicationId: string; applicationRevision: number }>(
    `SELECT p.application_id AS "applicationId",p.application_revision AS "applicationRevision"
     FROM consumer_package_provider p JOIN organization o ON o.id=p.organization_id
     JOIN supplier_application a ON (a.id,a.organization_id)=(p.application_id,p.organization_id)
     JOIN supplier_application_event e ON (e.application_id,e.version,e.revision)=(a.id,a.version,p.application_revision) AND e.action='approve'
     WHERE p.organization_id=$1 AND o.type='supplier' AND o.status='active' AND a.status='approved'
       AND p.approved_at<=$2 AND p.revoked_at IS NULL AND p.categories @> $3::text[]
     ${lock ? "FOR SHARE OF a" : ""}`,
    [candidate.organizationId,cutoff,categories],
  );
  if (!review) return;
  const provenanceClause =
    provenanceMode === "real_world"
      ? `AND b.location_provenance <> 'reviewed-synthetic-fixture' AND p.provenance <> 'reviewed-synthetic-fixture'`
      : provenanceMode === "synthetic"
        ? `AND b.location_provenance = 'reviewed-synthetic-fixture' AND p.provenance = 'reviewed-synthetic-fixture'`
        : "";
  const { rows: branches } = await client.query<Branch & {category: string}>(
    `SELECT ${branchProjection},s.category_id AS category ${branchJoin}
     WHERE (b.id,b.organization_id)=($1,$2) AND ${branchActive} ${provenanceClause}
       AND s.category_id=ANY($3::text[]) AND p.verified_at<=$4 AND b.approved_at<=$4 AND s.approved_at<=$4
     ORDER BY s.category_id ${lock ? "FOR SHARE OF p,b,s" : ""}`,
    [candidate.locationId,candidate.organizationId,categories,cutoff],
  );
  const tour = branches.find(branch => branch.category === "tours-experiences");
  if (!tour || distanceWithinRadius(geodesicMetres(anchor,tour)) === undefined ||
      ![scope.start,...scope.destinations].every(place => tour.localities.includes(place))) return;
  for (const service of scope.services) {
    const branch = branches.find(value => value.category === service.category);
    if (!branch || !packageBranchEligible(service,branch)) return;
    const line = service.category === "tours-experiences" ? { ...service, destinations: [...new Set([scope.start,...scope.destinations])] } : service;
    const match = await supplierMatch(client,candidate.organizationId,line,true,cutoff);
    if (!match?.eligible || match.applicationId !== review.applicationId || match.applicationRevision !== review.applicationRevision) return;
  }
  return review;
}

export async function packageSupplier(client: PoolClient, actorId: string, orgId: string) {
  const org = await lockOrganization(client,orgId,"read");
  if (org.type !== "supplier" || org.status !== "active" || !(await client.query(
    `SELECT 1 FROM organization_membership WHERE (organization_id,user_id)=($1,$2)
     AND status='active' AND role IN ('owner','admin') FOR SHARE`, [org.id,actorId],
  )).rowCount) throw unavailable();
  return org;
}

export async function lockLivePackage(client: PoolClient, org: Organization, id: string) {
  if (!packageMatchingEnabled()) throw unavailable();
  return lockLivePackageGrant(client, org, id);
}

export async function lockLivePackageGrant(client: PoolClient, org: Organization, id: string) {
  if (org.type !== "supplier" || org.status !== "active") throw unavailable();
  // Follow matching and request changes: organization, request, owner, grant and consent.
  const { rows: [target] } = await client.query<{ requestId: string }>(
    `SELECT q.id AS "requestId" FROM supplier_opportunity g JOIN travel_request q ON q.id=g.request_id
     WHERE (g.id,g.organization_id,g.policy_version)=($1,$2,$3) FOR SHARE OF q`,
    [id,org.id,packageOpportunityPolicy],
  );
  if (!target) throw unavailable();
  await lockRequestOwner(client,target.requestId);
  const locks = await client.query(
    `SELECT 1 FROM supplier_opportunity g
     JOIN supplier_profile p ON p.organization_id=g.organization_id
     JOIN supplier_application a ON (a.id,a.organization_id)=(g.application_id,g.organization_id)
     JOIN travel_opportunity_consent c ON (c.request_id,c.revision,c.policy_version)=(g.request_id,g.revision,g.policy_version)
     WHERE g.id=$1 FOR SHARE OF g,c,p,a`, [id],
  );
  if (!locks.rowCount) throw unavailable();
  const request = await requestScope(client,target.requestId,false);
  const { rows: [grant] } = await client.query<{
    locationId: string; applicationId: string; applicationRevision: number; expiresAt: Date; cutoff: Date;
    anchorKey: string; anchorRevision: number; sharedAt: Date; matchPolicy: string;
  }>(
    `SELECT g.operating_location_id AS "locationId",g.application_id AS "applicationId",g.application_revision AS "applicationRevision",
       LEAST(g.expires_at,c.expires_at,j.deadline,
         (SELECT min(consumer_line_deadline(q.updated_at,r.departure_date,l.service_schedule))
          FROM travel_request_service l WHERE (l.request_id,l.revision)=(q.id,q.revision))) AS "expiresAt",
       j.cohort_at AS cutoff,j.anchor_key AS "anchorKey",j.anchor_revision AS "anchorRevision",g.created_at AS "sharedAt",
       j.policy AS "matchPolicy"
     FROM supplier_opportunity g JOIN travel_request q ON (q.id,q.revision)=(g.request_id,g.revision)
     JOIN travel_request_revision r ON (r.request_id,r.revision)=(q.id,q.revision)
     JOIN "user" owner_account ON owner_account.id=q.customer_id
     JOIN supplier_profile p ON p.organization_id=g.organization_id
     JOIN travel_opportunity_consent c ON (c.request_id,c.revision,c.policy_version)=(g.request_id,g.revision,g.policy_version)
     JOIN geographic_match_job j ON j.id=g.match_job_id
     WHERE g.id=$1 AND c.granted_by=q.customer_id
       AND q.status='submitted' AND g.revoked_at IS NULL AND c.withdrawn_at IS NULL AND ${liveGrantOwnerSql}
       AND p.updated_at<=g.created_at`, [id],
  );
  if (!grant || !request.open || request.consent !== "granted" || !await lockGrantGeography(client,id)) throw unavailable();
  const scope = await packageScope(client,target.requestId,request);
  const provenanceMode: ProvenanceMode = isRealWorldMatchingPolicy(grant.matchPolicy) ? "real_world" : "synthetic";
  const anchor = await verifiedPlace(client,grant.anchorKey,grant.cutoff,{ provenanceMode, revision: grant.anchorRevision });
  if (!scope || !anchor || anchor.key !== scope.start || anchor.revision !== grant.anchorRevision) throw unavailable();
  const match = await packageProviderMatch(client,scope,{ organizationId: org.id, locationId: grant.locationId },anchor,grant.cutoff,true,provenanceMode);
  const { rows: [clock] } = await client.query<{ now: Date }>("SELECT clock_timestamp() AS now");
  if (!match || match.applicationId !== grant.applicationId || match.applicationRevision !== grant.applicationRevision ||
      !clock || grant.expiresAt <= clock.now) throw unavailable();
  return { ...scope, id, requestId: target.requestId, revision: request.revision, expiresAt: grant.expiresAt, sharedAt: grant.sharedAt };
}

export function projectPackage(scope: PackageScope) {
  return {
    kind: scope.services.length === 1 ? "tour" as const : "package" as const,
    start: scope.start, destinations: scope.destinations,
    services: scope.services.map(({ projection, party, matchingLocation, attributes, required }) =>
      ({ ...projection, party, matchingLocation, attributes, required })),
  };
}

export type PackageProjection = ReturnType<typeof projectPackage>;

export function readPackageOpportunity(headers: Headers, organizationValue: unknown, opportunityValue: unknown) {
  return withActor(headers, async (client, actor, assertSessionCurrent) => {
    if (!packageMatchingEnabled()) throw unavailable();
    const org = await packageSupplier(client,actor.id,organizationId(organizationValue));
    const id = parse(z.uuid(),opportunityValue);
    const scope = await lockLivePackage(client,org,id);
    await assertSessionCurrent();
    return { id, expiresAt: scope.expiresAt, ...projectPackage(scope) };
  });
}
