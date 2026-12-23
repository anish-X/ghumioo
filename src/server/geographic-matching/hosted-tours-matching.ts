import "server-only";
import { z } from "zod";
import { currentOperator, FoundationError, operatorAssurance, requirePlatformAccess, requireUnconflictedOperator, withActor } from "@/server/auth/authorization";
import { foundationConfig } from "@/server/database/environment";
import { transaction, UnknownCommitOutcomeError } from "@/server/database/connection";
import { packageScope } from "@/server/opportunities/packages";
import { requireOpportunityOrigin } from "@/server/opportunities/policy";
import { opportunityRevision, requestScope, unavailable } from "@/server/opportunities/requests";
import { lockOrganization, parse } from "@/server/organizations/policy";
import { readHostedToursPilot } from "@/server/travel-requests/hosted-tours-pilot";
import { nearbyBranches, verifiedPlace, type RankedBranch } from "./geography";
import { qualifyReviewedToursBranches } from "./hosted-tours";

const admissionInput = z.strictObject({ requestId: z.uuid(), revision: opportunityRevision });

function hostedMatchingPilot() {
  if (process.env.GHUMIOO_HOSTED_TOURS_CANDIDATE_MATCHING_ENABLED !== "true") return;
  return readHostedToursPilot(process.env, foundationConfig());
}

export async function admitHostedToursMatch(headers: Headers, rawInput: unknown) {
  const pilot = hostedMatchingPilot();
  if (!pilot) throw unavailable();
  requireOpportunityOrigin(headers);
  const { requestId, revision } = parse(admissionInput, rawInput);
  return withActor(headers, async (client, actor, assertSessionCurrent) => {
    const operator = await currentOperator(client, actor);
    if (operator?.mode !== "totp" || !operator.totp) throw unavailable();
    if (!await operatorAssurance(client, operator, "recent")) {
      throw new FoundationError("operator_mfa", "Verify your authenticator app again to continue.", "recent");
    }
    await requireUnconflictedOperator(client, actor);
    const { rows: [owner] } = await client.query<{ customer_id: string; hosted_anchor_key: string; hosted_anchor_revision: number }>(
      `SELECT q.customer_id,c.hosted_anchor_key,c.hosted_anchor_revision FROM travel_request q
        JOIN consumer_package_scope s ON (s.request_id,s.revision)=(q.id,q.revision)
        JOIN travel_opportunity_consent c ON (c.request_id,c.revision,c.policy_version)=(q.id,q.revision,s.consent_policy)
       WHERE (q.id,q.revision,q.status,c.hosted_tours_generation)=($1,$2,'submitted',$3)`, [requestId, revision, pilot.generation],
    );
    if (!owner || !pilot.travellerIds.includes(owner.customer_id) || !pilot.tripStarts.some(({ key, revision }) =>
      key === owner.hosted_anchor_key && revision === owner.hosted_anchor_revision)) throw unavailable();

    const { rows: [admitted] } = await client.query<{ id: string | null }>(
      `SELECT public.admit_hosted_tours_match($1,$2,$3,$4,$5,$6) AS id`,
      [requestId, revision, operator.sessionId, pilot.id, pilot.generation, pilot.fingerprint],
    );
    if (!admitted?.id) throw unavailable();
    await requirePlatformAccess(client, actor, { assurance: "recent" });
    await assertSessionCurrent();
    if (hostedMatchingPilot()?.fingerprint !== pilot.fingerprint) throw unavailable();
    return { jobId: admitted.id };
  });
}

type Job = {
  id: string; request_id: string; request_revision: number; service_line_id: string;
  anchor_key: string; anchor_revision: number; lease_token: string; lease_until: Date;
};

/** Trusted worker pass for one job. This entry never enters fixture issuance. */
export async function runHostedToursCandidatePass() {
  const pilot = hostedMatchingPilot();
  if (!pilot) return false;
  const authority = [pilot.id, pilot.generation, pilot.fingerprint];
  const job = await transaction(async client => {
    const { rows: [leased] } = await client.query<Job>(
      `SELECT * FROM public.claim_hosted_tours_match($1,$2,$3)`, authority,
    );
    if (hostedMatchingPilot()?.fingerprint !== pilot.fingerprint) throw unavailable();
    return leased;
  }).catch(error => {
    if (error instanceof FoundationError) return undefined;
    throw error;
  });
  if (!job) return false;
  const execution = [job.id, job.lease_token, ...authority];

  try {
    await transaction(async client => {
      const { rows: [clock] } = await client.query<{ cutoff: Date }>("SELECT clock_timestamp() AS cutoff");
      if (!clock) throw unavailable();
      const anchor = await verifiedPlace(client, job.anchor_key, clock.cutoff, { revision: job.anchor_revision, provenanceMode: "real_world" });
      const branches = anchor ? await nearbyBranches(client, anchor, "tours-experiences", clock.cutoff, { provenanceMode: "real_world" }) : [];
      const byOrganization = new Map<string, RankedBranch[]>();
      for (const branch of branches) {
        const group = byOrganization.get(branch.organizationId);
        if (group) group.push(branch);
        else byOrganization.set(branch.organizationId, [branch]);
      }
      // The local worker orders each organization before the request. Take
      // multiple organization locks in stable order before final revalidation.
      const organizations = [];
      for (const id of [...byOrganization.keys()].sort()) organizations.push(await lockOrganization(client,id,"read"));
      const { rows: [lease] } = await client.query<{ active: boolean }>(
        `SELECT public.lock_hosted_tours_match_execution($1,$2,$3,$4,$5) AS active`, execution,
      );
      if (!lease?.active) return;
      const request = await requestScope(client, job.request_id, false);
      const scope = await packageScope(client, job.request_id, request);
      if (!anchor || scope?.start !== anchor.key || scope.tourLineId !== job.service_line_id) {
        await client.query(`SELECT public.finish_hosted_tours_match($1,$2,$3,$4,$5,NULL)`, execution);
        return;
      }
      const candidates = [];
      for (const org of organizations) {
        const [selected] = await qualifyReviewedToursBranches(client, scope, org, anchor, clock.cutoff, byOrganization.get(org.id)!);
        if (selected) candidates.push({ organization_id: org.id, location_id: selected.locationId,
          branch_revision: selected.branchRevision, distance: selected.distance });
      }
      if (hostedMatchingPilot()?.fingerprint !== pilot.fingerprint) throw unavailable();
      await client.query(`SELECT public.finish_hosted_tours_match($1,$2,$3,$4,$5,$6)`, [...execution, JSON.stringify(candidates)]);
      if (hostedMatchingPilot()?.fingerprint !== pilot.fingerprint) throw unavailable();
    });
  } catch (error) {
    if (error instanceof UnknownCommitOutcomeError || error instanceof FoundationError) return true;
    await transaction(client => client.query(`SELECT public.fail_hosted_tours_match($1,$2)`, [job.id, job.lease_token]));
    console.error("Hosted Tours candidate pass failed and will require retry or review.");
  }
  return true;
}
