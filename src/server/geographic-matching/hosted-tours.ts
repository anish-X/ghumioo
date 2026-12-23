import "server-only";
import type { PoolClient } from "pg";
import { z } from "zod";
import { rankNearestOrganizationBranches } from "@/features/geographic-matching/eligibility";
import { distanceWithinRadius, geodesicMetres } from "@/features/geographic-matching/geodesic";
import { realWorldPackageMatchingPolicy } from "@/features/geographic-matching/policy";
import { packageOpportunityPolicy } from "@/features/opportunities/contract";
import { FoundationError, requirePlatformAccess, requireUnconflictedOperator, withActor, type Actor } from "@/server/auth/authorization";
import { requireVerifiedContacts } from "@/server/auth/contact-authorization";
import { packageItinerary, packageProviderMatch } from "@/server/opportunities/packages";
import { requireOpportunityOrigin } from "@/server/opportunities/policy";
import { opportunityRevision, requestScope, unavailable } from "@/server/opportunities/requests";
import { lockOrganization, parse, type Organization } from "@/server/organizations/policy";
import { requireHostedToursAuthority } from "@/server/travel-requests/hosted-tours-pilot";
import { resolveAndLockRealWorldRequestAnchors } from "./anchors";
import { lockCurrentBranch, nearbyBranches, verifiedPlace, type Place, type RankedBranch } from "./geography";
import { hostedToursGeography } from "./hosted-tours-policy";

const qualificationInput = z.strictObject({
  requestId: z.uuid(),
  revision: opportunityRevision,
  organizationId: z.uuid(),
});

async function requireGeographicOperator(client: PoolClient, actor: Actor, organizationId: string) {
  await requirePlatformAccess(client, actor, { assurance: "recent" });
  await requireUnconflictedOperator(client, actor, organizationId);
  const { rows: [grant] } = await client.query<{ generation: number | null }>(
    "SELECT public.lock_geographic_location_operator($1) AS generation", [actor.id],
  );
  if (grant?.generation == null) throw new FoundationError("forbidden", "Geographic qualification permission is required.");
}

/** Checks an exact approved branch and its independent review evidence under row locks. */
async function independentBranchRevision(client: PoolClient, locationId: string, organizationId: string) {
  const { rows: [branch] } = await client.query<{ revision: number }>(
    `SELECT b.revision FROM supplier_operating_location b
       JOIN geographic_place p ON (p.place_key,p.revision) = (b.place_key,b.place_revision)
      WHERE (b.id,b.organization_id) = ($1,$2)
        AND b.location_provenance = 'supplier-submitted-reviewed'
        AND b.coordinate_source <> 'reference_fixture'
        AND b.reviewed_by IS NOT NULL AND b.submitted_by IS NOT NULL AND b.submitted_at IS NOT NULL
        AND b.reviewed_by <> b.submitted_by AND b.reviewed_at >= b.submitted_at
        AND p.reviewed_by IS NOT NULL AND p.verified_at <= b.approved_at
        AND EXISTS (SELECT 1 FROM supplier_operating_location_event e
          WHERE (e.location_id,e.branch_id,e.revision) = (b.id,b.branch_id,b.revision)
            AND e.action = 'approved' AND e.actor_role = 'operator' AND e.actor_id = b.reviewed_by
            AND e.occurred_at >= b.approved_at)
        AND NOT EXISTS (SELECT 1 FROM organization_membership m
          WHERE (m.organization_id,m.user_id) = (b.organization_id,b.reviewed_by))
      FOR SHARE OF b,p`, [locationId, organizationId],
  );
  return branch?.revision;
}

async function independentPackageReview(client: PoolClient, organizationId: string, applicationId: string, revision: number) {
  const { rowCount } = await client.query(
    `SELECT 1 FROM consumer_package_provider p
       JOIN supplier_application a ON (a.id,a.organization_id) = (p.application_id,p.organization_id)
       JOIN supplier_application_event e ON (e.application_id,e.version,e.revision) = (a.id,a.version,p.application_revision)
      WHERE (p.organization_id,p.application_id,p.application_revision) = ($1,$2,$3)
        AND p.revoked_at IS NULL AND e.action = 'approve'
        AND p.approved_by <> a.applicant_id AND e.actor_id <> a.applicant_id
        AND NOT EXISTS (SELECT 1 FROM organization_membership m
          WHERE m.organization_id = a.organization_id AND m.user_id IN (p.approved_by,e.actor_id))`,
    [organizationId, applicationId, revision],
  );
  return Boolean(rowCount);
}

export async function qualifyReviewedToursBranches(
  client: PoolClient,
  scope: NonNullable<Awaited<ReturnType<typeof packageItinerary>>>,
  org: Organization,
  anchor: Place,
  cutoff: Date,
  candidates: RankedBranch[],
) {
  // The caller holds the organization lock. Lock the verified business and an
  // authorized recipient through the decision, including account suspension.
  if (org.type !== "supplier" || org.status !== "active" || !(await client.query(
    `SELECT 1 FROM supplier_profile p JOIN organization_membership m ON m.organization_id=p.organization_id
      JOIN "user" u ON u.id=m.user_id
     WHERE p.organization_id=$1 AND p.verification_status='verified' AND p.eligibility_status='eligible'
       AND m.status='active' AND m.role IN ('owner','admin') AND u.status='active' AND u."emailVerified"
     ORDER BY m.user_id LIMIT 1 FOR SHARE OF p,m,u`, [org.id],
  )).rowCount) return [];

  const qualified = [];
  for (const candidate of candidates) {
    const branch = await lockCurrentBranch(client, candidate.locationId, "tours-experiences", { provenanceMode: "real_world" });
    if (!branch || branch.organizationId !== org.id) continue;
    const distance = distanceWithinRadius(geodesicMetres(anchor, branch));
    if (distance === undefined) continue;
    const review = await packageProviderMatch(client, scope, branch, anchor, cutoff, true, "real_world");
    if (!review || !await independentPackageReview(client, org.id, review.applicationId, review.applicationRevision)) continue;
    const branchRevision = await independentBranchRevision(client, branch.locationId, org.id);
    if (!branchRevision) continue;
    qualified.push({ organizationId: org.id, locationId: branch.locationId, branchRevision, distance, ...review });
  }
  return rankNearestOrganizationBranches(qualified);
}

/**
 * Server-only operator evaluation of one admitted revision against one supplier.
 * A result is a transaction-time observation; future matching must reauthorize
 * and reevaluate. This path never creates jobs, grants, quotes or delivery work.
 */
export async function qualifyHostedToursGeography(headers: Headers, rawInput: unknown) {
  const pilot = hostedToursGeography();
  if (!pilot) throw unavailable();
  requireOpportunityOrigin(headers);
  const { requestId, revision, organizationId } = parse(qualificationInput, rawInput);

  return withActor(headers, async (client, actor, assertSessionCurrent) => {
    await requireGeographicOperator(client, actor, organizationId);
    // Match the existing organization -> request -> owner -> consent lock order.
    const org = await lockOrganization(client, organizationId, "read");
    const { rows: [owner] } = await client.query<{ customer_id: string }>(
      "SELECT customer_id FROM travel_request WHERE id=$1 FOR SHARE", [requestId],
    );
    if (!owner || !pilot.travellerIds.includes(owner.customer_id)) throw unavailable();
    await requireVerifiedContacts(client, { id: owner.customer_id });
    await client.query(`SELECT 1 FROM travel_opportunity_consent
      WHERE (request_id,revision,policy_version)=($1,$2,$3) FOR SHARE`, [requestId, revision, packageOpportunityPolicy]);
    const request = await requestScope(client, requestId, false, owner.customer_id);
    if (request.revision !== revision || !request.open || request.consent !== "granted" ||
        request.policy !== packageOpportunityPolicy || !request.hasTours) throw unavailable();

    const bound = await resolveAndLockRealWorldRequestAnchors(client, requestId, revision).catch((error: unknown) => {
      if (error instanceof FoundationError) throw unavailable();
      throw error;
    });
    if (bound.kind !== "package" || !pilot.tripStarts.some(start =>
      start.key === bound.anchor.key && start.revision === bound.anchor.revision)) throw unavailable();
    // Admission uses the same anchor-before-authority ordering. No current
    // profile or same-name reference can stand in for the original admission.
    await requireHostedToursAuthority(client, pilot);
    const evidence = async () => {
      const { rows: [decision] } = await client.query<{ eligible: boolean }>(
        "SELECT public.hosted_tours_geographic_evidence($1,$2,$3,$4,$5,$6,$7) AS eligible",
        [requestId, revision, pilot.id, pilot.generation, pilot.fingerprint, bound.anchor.key, bound.anchor.revision],
      );
      if (decision?.eligible !== true) throw unavailable();
    };
    await evidence();

    const { rows: [clock] } = await client.query<{ cutoff: Date }>("SELECT clock_timestamp() AS cutoff");
    if (!clock) throw unavailable();
    const anchor = await verifiedPlace(client, bound.anchor.key, clock.cutoff, {
      revision: bound.anchor.revision, provenanceMode: "real_world", lock: true,
    });
    const scope = await packageItinerary(client, requestId, request, bound.tourLineId);
    if (!anchor || !scope || scope.start !== anchor.key || scope.tourLineId !== bound.tourLineId) throw unavailable();

    const candidates = await nearbyBranches(client, anchor, "tours-experiences", clock.cutoff, {
      provenanceMode: "real_world", organizationId,
    });
    const [selected] = await qualifyReviewedToursBranches(client, scope, org, anchor, clock.cutoff, candidates);

    // Recheck clock-sensitive authorization after all potentially blocking reads.
    await evidence();
    const current = await requestScope(client, requestId, false, owner.customer_id);
    await requireGeographicOperator(client, actor, organizationId);
    await assertSessionCurrent();
    if (!current.open || current.consent !== "granted" || current.revision !== revision ||
        hostedToursGeography()?.fingerprint !== pilot.fingerprint) throw unavailable();
    return selected ? {
      eligible: true as const, requestId, revision, policy: realWorldPackageMatchingPolicy,
      anchor: bound.anchor, ...selected,
    } : { eligible: false as const };
  });
}
