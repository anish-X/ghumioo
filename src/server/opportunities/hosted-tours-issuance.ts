import "server-only";
import type { PoolClient } from "pg";
import { z } from "zod";
import { actorSessionMeta, currentOperator, FoundationError, operatorAssurance, requirePlatformAccess, requireUnconflictedOperator, withActor, type Actor } from "@/server/auth/authorization";
import { foundationConfig } from "@/server/database/environment";
import { nearbyBranches, verifiedPlace } from "@/server/geographic-matching/geography";
import { qualifyReviewedToursBranches } from "@/server/geographic-matching/hosted-tours";
import { lockOrganization, organizationId, parse, type Organization } from "@/server/organizations/policy";
import { readHostedToursPilot } from "@/server/travel-requests/hosted-tours-pilot";
import { packageScope, packageSupplier, projectPackage } from "./packages";
import { requireOpportunityOrigin } from "./policy";
import { opportunityRevision, requestScope, unavailable } from "./requests";

const issuanceInput = z.strictObject({
  requestId: z.uuid(), revision: opportunityRevision, jobId: z.uuid(), organizationId: z.uuid(), locationId: z.uuid(),
});

export function hostedToursIssuancePilot() {
  if (process.env.GHUMIOO_HOSTED_TOURS_OPPORTUNITY_ISSUANCE_ENABLED !== "true") return;
  return readHostedToursPilot(process.env, foundationConfig());
}

export type IssuancePilot = NonNullable<ReturnType<typeof hostedToursIssuancePilot>>;
export type CandidateBinding = {
  request_id: string; request_revision: number; owner_id: string; tour_line_id: string;
  anchor_key: string; anchor_revision: number; branch_revision: number; distance: number;
  application_id: string; application_revision: number; expires_at: Date;
};
type IssuedBinding = CandidateBinding & { opportunity_id: string; location_id: string; shared_at: Date };

export function hostedToursAuthorityParameters(pilot: IssuancePilot) {
  return [pilot.id, pilot.generation, pilot.fingerprint];
}

export async function revalidateHostedToursCandidate(client: PoolClient, org: Organization, pilot: IssuancePilot, candidate: CandidateBinding, locationId: string) {
  if (!pilot.travellerIds.includes(candidate.owner_id) || !pilot.tripStarts.some(({ key, revision }) =>
    key === candidate.anchor_key && revision === candidate.anchor_revision)) return;
  const request = await requestScope(client, candidate.request_id, false, candidate.owner_id);
  if (request.revision !== candidate.request_revision || !request.open || request.consent !== "granted") return;
  const scope = await packageScope(client, candidate.request_id, request);
  if (!scope || scope.start !== candidate.anchor_key || scope.tourLineId !== candidate.tour_line_id) return;
  const { rows: [clock] } = await client.query<{ now: Date }>("SELECT clock_timestamp() AS now");
  if (!clock || candidate.expires_at <= clock.now) return;
  const anchor = await verifiedPlace(client, candidate.anchor_key, clock.now,
    { revision: candidate.anchor_revision, provenanceMode: "real_world", lock: true });
  if (!anchor) return;
  const nearby = await nearbyBranches(client, anchor, "tours-experiences", clock.now, { provenanceMode: "real_world", organizationId: org.id });
  const [selected] = await qualifyReviewedToursBranches(client, scope, org, anchor, clock.now, nearby);
  if (selected?.locationId !== locationId || selected.branchRevision !== candidate.branch_revision ||
      selected.distance !== candidate.distance || selected.applicationId !== candidate.application_id ||
      selected.applicationRevision !== candidate.application_revision) return;
  return scope;
}

/** Explicitly issues one existing candidate. The matching worker never calls this operation. */
export async function issueHostedToursOpportunity(headers: Headers, rawInput: unknown) {
  const pilot = hostedToursIssuancePilot();
  if (!pilot) throw unavailable();
  requireOpportunityOrigin(headers);
  const input = parse(issuanceInput, rawInput);
  return withActor(headers, async (client, actor, assertSessionCurrent) => {
    const operator = await currentOperator(client, actor);
    if (operator?.mode !== "totp" || !operator.totp) throw unavailable();
    if (!await operatorAssurance(client, operator, "recent")) {
      throw new FoundationError("operator_mfa", "Verify your authenticator app again to continue.", "recent");
    }
    await requireUnconflictedOperator(client, actor, input.organizationId);
    const org = await lockOrganization(client, input.organizationId, "read");
    const binding = [input.jobId, org.id, input.locationId];
    const authorization = [operator.sessionId, ...hostedToursAuthorityParameters(pilot)];
    const { rows: [candidate] } = await client.query<CandidateBinding>(
      "SELECT * FROM public.inspect_hosted_tours_issuance($1,$2,$3,$4,$5,$6,$7)", [...binding, ...authorization],
    );
    if (!candidate || candidate.request_id !== input.requestId || candidate.request_revision !== input.revision ||
      !await revalidateHostedToursCandidate(client, org, pilot, candidate, input.locationId)) throw unavailable();
    const { rows: [issued] } = await client.query<{ id: string | null }>(
      "SELECT public.issue_hosted_tours_opportunity($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11) AS id",
      [input.requestId, input.revision, ...binding, candidate.application_id, candidate.application_revision, ...authorization],
    );
    if (!issued?.id || hostedToursIssuancePilot()?.fingerprint !== pilot.fingerprint) throw unavailable();
    await requirePlatformAccess(client, actor, { assurance: "recent" });
    await assertSessionCurrent();
    return { opportunityId: issued.id };
  });
}

export async function hostedToursSupplierBindings(client: PoolClient, actor: Actor, org: Organization, pilot: IssuancePilot, id?: string) {
  const session = actorSessionMeta(client, actor);
  if (!session) throw unavailable();
  const { rows } = await client.query<IssuedBinding>(
    "SELECT * FROM public.read_hosted_tours_opportunities($1,$2,$3,$4,$5,$6)", [org.id, id ?? null, session.sessionId, ...hostedToursAuthorityParameters(pilot)],
  );
  return rows;
}

export async function hostedToursSupplierOpportunities(client: PoolClient, actor: Actor, org: Organization, pilot: IssuancePilot, id?: string) {
  const rows = await hostedToursSupplierBindings(client, actor, org, pilot, id);
  const opportunities = [];
  for (const row of rows) {
    const scope = await revalidateHostedToursCandidate(client, org, pilot, row, row.location_id);
    if (scope) opportunities.push({ id: row.opportunity_id, expiresAt: row.expires_at, sharedAt: row.shared_at, package: projectPackage(scope) });
  }
  const { rows: [clock] } = await client.query<{ now: Date }>("SELECT clock_timestamp() AS now");
  if (!clock || hostedToursIssuancePilot()?.fingerprint !== pilot.fingerprint) throw unavailable();
  return { rows: opportunities.filter(opportunity => opportunity.expiresAt > clock.now), checkedAt: clock.now };
}

export function readHostedToursSupplierOpportunity(headers: Headers, organizationValue: unknown, opportunityValue: unknown) {
  const pilot = hostedToursIssuancePilot();
  if (!pilot) return Promise.resolve(undefined);
  return withActor(headers, async (client, actor, assertSessionCurrent) => {
    const org = await packageSupplier(client, actor.id, organizationId(organizationValue));
    const id = parse(z.uuid(), opportunityValue, "This opportunity is unavailable.");
    const { rows: [opportunity] } = await hostedToursSupplierOpportunities(client, actor, org, pilot, id);
    if (!opportunity) throw unavailable();
    await assertSessionCurrent();
    return opportunity;
  });
}
