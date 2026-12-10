import "server-only";
import { consumerQuotationCategories, supportsConsumerQuotation } from "@/config/category-capabilities";
import type { PoolClient } from "pg";
import { operatingScopeEligible } from "@/features/geographic-matching/eligibility";
import { distanceWithinRadius, geodesicMetres } from "@/features/geographic-matching/geodesic";
import { packageOpportunityPolicy, serviceOpportunityPolicy, type OpportunityCategory } from "@/features/opportunities/contract";
import { FoundationError } from "@/server/auth/authorization";
import { transaction, UnknownCommitOutcomeError } from "@/server/database/connection";
import { supplierMatch } from "@/server/opportunities/matching";
import { packageProviderMatch, packageScope } from "@/server/opportunities/packages";
import { lockRequestOwner, requestLines, requestScope } from "@/server/opportunities/requests";
import { lockOrganization } from "@/server/organizations/policy";
import { lockCurrentBranch, nearbyBranches, verifiedPlace, type Place } from "./geography";
import { enqueueMarketplaceNotice } from "./notices";
import { fixtureBatchSize, geographicMode, packageMatchingEnabled } from "./policy";

type Job = {
  id: string; request_id: string; request_revision: number; category_id: OpportunityCategory;
  service_line_id: string; consent_policy: string; owner_generation: number;
  mode: "automatic" | "shadow"; policy: string; deadline: Date; cohort_at: Date | null;
  anchor_key: string | null; anchor_revision: number | null; lease_token: string;
};

export async function enqueueGeographicMatch(client: PoolClient, requestId: string, revision: number, consentPolicy: string, deadline: Date, actorId: string) {
  const mode = geographicMode();
  if (!mode) return;
  if (consentPolicy === packageOpportunityPolicy) {
    if (!packageMatchingEnabled()) return;
    await client.query(
      `INSERT INTO geographic_match_job
        (request_id,request_revision,service_line_id,category_id,consent_policy,owner_generation,mode,deadline,policy)
       SELECT s.request_id,s.revision,s.tour_line_id,s.category_id,s.consent_policy,u.decision_auth_generation,$3,
         LEAST($4::timestamptz,(SELECT min(consumer_line_deadline(q.updated_at,r.departure_date,l.service_schedule))
           FROM travel_request_service l WHERE (l.request_id,l.revision)=(s.request_id,s.revision))),
         'package-50000-wgs84-fixture-v1'
       FROM consumer_package_scope s JOIN travel_request q ON (q.id,q.revision)=(s.request_id,s.revision)
       JOIN travel_request_revision r ON (r.request_id,r.revision)=(s.request_id,s.revision)
       JOIN "user" u ON u.id=q.customer_id AND u.status='active' AND u."emailVerified"
       WHERE (q.id,q.revision,q.customer_id,q.status)=($1,$2,$5,'submitted')
       ON CONFLICT (service_line_id) DO NOTHING`, [requestId,revision,mode,deadline,actorId],
    );
    return;
  }
  await client.query(
    `INSERT INTO geographic_match_job
      (request_id,request_revision,service_line_id,category_id,consent_policy,owner_generation,mode,deadline,policy)
     SELECT l.request_id,l.revision,l.line_id,l.category_id,$3,u.decision_auth_generation,$4,
       LEAST($5::timestamptz,consumer_line_deadline(q.updated_at,r.departure_date,l.service_schedule)),'service-50000-wgs84-fixture-v2'
     FROM travel_request_service l JOIN travel_request q ON (q.id,q.revision) = (l.request_id,l.revision)
     JOIN travel_request_revision r ON (r.request_id,r.revision) = (l.request_id,l.revision)
     JOIN "user" u ON u.id = q.customer_id AND u.status = 'active' AND u."emailVerified"
     WHERE (q.id,q.revision,q.customer_id,q.status) = ($1,$2,$6,'submitted') AND l.category_id = ANY($7::text[])
     ON CONFLICT (service_line_id) DO NOTHING`, [requestId, revision, consentPolicy, mode, deadline, actorId, consumerQuotationCategories],
  );
}

async function leaseJob(mode: Job["mode"]) {
  return transaction(async client => {
    const { rows: [job] } = await client.query<Job & { recovered: boolean }>(
      `UPDATE geographic_match_job j SET status = 'matching', lease_token = gen_random_uuid(),
         lease_until = statement_timestamp() + interval '30 seconds'
       FROM (SELECT id, lease_token IS NOT NULL AS recovered FROM geographic_match_job WHERE mode = $1 AND status IN ('queued','matching')
         AND next_attempt_at <= statement_timestamp()
         AND (lease_until IS NULL OR lease_until <= statement_timestamp())
         AND (consent_policy <> $2 OR $3)
         ORDER BY deadline, next_attempt_at, id LIMIT 1 FOR UPDATE SKIP LOCKED) due
       WHERE j.id = due.id RETURNING j.*, due.recovered`, [mode,packageOpportunityPolicy,packageMatchingEnabled()],
    );
    return job;
  });
}

async function activeLease(client: PoolClient, job: Job) {
  const { rowCount } = await client.query(
    `SELECT 1 FROM geographic_match_job WHERE id = $1 AND lease_token = $2 AND lease_until > statement_timestamp()
       AND status = 'matching' FOR UPDATE`, [job.id, job.lease_token],
  );
  return Boolean(rowCount);
}

type Terminal = "matched" | "no_match" | "location_required" | "shadow_complete" | "suppressed" | "expired";

async function finish(client: PoolClient, job: Job, status: Terminal, reason: string | null = null) {
  await client.query(
    `UPDATE geographic_match_job SET status = $3, reason = $4, lease_token = NULL, lease_until = NULL
     WHERE id = $1 AND lease_token = $2`, [job.id, job.lease_token, status, reason],
  );
}

async function scope(client: PoolClient, job: Job) {
  if (!supportsConsumerQuotation(job.category_id)) {
    await finish(client, job, "suppressed", "scope_closed");
    return;
  }
  await requestScope(client, job.request_id, "share");
  const generation = await lockRequestOwner(client, job.request_id).catch((error: unknown) => {
    if (error instanceof FoundationError && error.code === "missing") return null;
    throw error;
  });
  // Resolve request/consent and clock again after obtaining authorization locks.
  const request = await requestScope(client, job.request_id, false);
  if (+job.deadline <= Date.now() || request.consent === "expired") {
    await finish(client, job, "expired", "cutoff_expired");
    return;
  }
  if (![serviceOpportunityPolicy,packageOpportunityPolicy].includes(job.consent_policy) || request.policy !== job.consent_policy ||
      generation !== job.owner_generation || request.revision !== job.request_revision || !request.open || request.consent !== "granted") {
    await finish(client, job, "suppressed", "scope_closed");
    return;
  }
  if (job.consent_policy === packageOpportunityPolicy) {
    const packageTrip = await packageScope(client,job.request_id,request);
    if (!packageTrip || packageTrip.tourLineId !== job.service_line_id) {
      await finish(client,job,"location_required","service_location_unresolved");
      return;
    }
    return { kind: "package" as const, packageTrip, anchorKey: packageTrip.start };
  }
  const line = (await requestLines(client, job.request_id, request)).find(({ id }) => id === job.service_line_id);
  if (!line?.projection) {
    await finish(client, job, "location_required", "service_location_unresolved");
    return;
  }
  return { kind: "line" as const, line, projection: line.projection, anchorKey: line.matchingLocation ?? null };
}

async function initialize(job: Job) {
  return transaction(async client => {
    if (!await activeLease(client, job)) return;
    const live = await scope(client, job);
    if (!live) return;
    const { rows: [clock] } = await client.query<{ as_of: Date }>("SELECT statement_timestamp() AS as_of");
    const cutoff = clock!.as_of;
    const anchor = await verifiedPlace(client, live.anchorKey, cutoff);
    if (!anchor) {
      await finish(client, job, "location_required", "service_location_unresolved");
      return;
    }
    await client.query(
      `UPDATE geographic_match_job SET cohort_at = $2,anchor_key = $3,anchor_revision = $4 WHERE id = $1`,
      [job.id, cutoff, anchor.key, anchor.revision],
    );

    const eligible = (await nearbyBranches(client, anchor, job.category_id, cutoff))
      .filter(branch => live.kind === "package" || operatingScopeEligible(live.projection, live.line.attributes, branch))
      .sort((a, b) => a.distance - b.distance || a.locationId.localeCompare(b.locationId));
    const seen = new Set<string>();
    for (const branch of eligible) {
      if (seen.has(branch.organizationId)) continue;
      const match = live.kind === "package"
        ? await packageProviderMatch(client,live.packageTrip,branch,anchor,cutoff,false)
        : await supplierMatch(client, branch.organizationId, live.line, true, cutoff);
      if (!match || ("eligible" in match && !match.eligible)) continue;
      seen.add(branch.organizationId);
      await client.query(
        `INSERT INTO geographic_match_candidate (job_id,organization_id,location_id,anchor,distance_metres,status)
         VALUES ($1,$2,$3,'service',$4,$5) ON CONFLICT DO NOTHING`,
        [job.id, branch.organizationId, branch.locationId, branch.distance, job.mode === "automatic" ? "pending" : "shadow"],
      );
    }
    if (job.mode === "shadow") {
      await finish(client, job, "shadow_complete");
      return;
    }
    return { ...job, cohort_at: cutoff, anchor_key: anchor.key, anchor_revision: anchor.revision };
  });
}

type Candidate = { organizationId: string; locationId: string };

async function processCandidate(job: Job, candidate: Candidate) {
  return transaction(async client => {
    if (!await activeLease(client, job)) return false;
    const org = await lockOrganization(client, candidate.organizationId, "read");
    const live = await scope(client, job);
    if (!live) return false;
    const mark = (status: "issued" | "skipped") => client.query(
      "UPDATE geographic_match_candidate SET status = $3 WHERE job_id = $1 AND organization_id = $2 AND anchor = 'service'",
      [job.id, org.id, status],
    );
    // An exclusive organization change serializes existing approval/membership
    // authority. Lock its eligibility profile as well and read after waits.
    await client.query("SELECT 1 FROM supplier_profile WHERE organization_id = $1 FOR SHARE", [org.id]);
    const anchor = await verifiedPlace(client, job.anchor_key, job.cohort_at!);
    if (!anchor || anchor.key !== live.anchorKey || anchor.revision !== job.anchor_revision) {
      await finish(client, job, "location_required", "service_location_unresolved");
      return false;
    }
    const anchorLock = await client.query(
      `SELECT 1 FROM geographic_place WHERE (place_key,revision) = ($1,$2) AND verified_at IS NOT NULL
       AND retired_at IS NULL FOR SHARE`, [anchor.key, anchor.revision],
    );
    if (!anchorLock.rowCount) {
      await finish(client, job, "location_required", "service_location_unresolved");
      return false;
    }
    const match = live.kind === "package"
      ? await packageProviderMatch(client,live.packageTrip,candidate,anchor,job.cohort_at!,true)
      : await matchServiceCandidate(client,live,candidate,anchor,job.cohort_at!);
    if (org.type !== "supplier" || !match?.applicationId || !match.applicationRevision) {
      await mark("skipped");
      return true;
    }
    const { rows: [grant] } = await client.query<{ id: string; expires_at: Date }>(
      `INSERT INTO supplier_opportunity (organization_id,request_id,revision,category_id,application_id,application_revision,
           policy_version,projection,issuer,match_job_id,operating_location_id,match_anchor,created_at,expires_at)
       SELECT $1,$2,$3,$4,$5,$6,$7,$8,'geographic_worker',$9,$10,'service',statement_timestamp(),
         LEAST(c.expires_at, $11, statement_timestamp() + interval '7 days')
       FROM travel_opportunity_consent c WHERE (c.request_id,c.revision,c.policy_version) = ($2,$3,$7)
         AND c.withdrawn_at IS NULL AND c.expires_at > statement_timestamp()
       ON CONFLICT (organization_id,service_line_id) DO NOTHING RETURNING id, expires_at`,
      [org.id, job.request_id, job.request_revision, job.category_id, match.applicationId, match.applicationRevision,
        job.consent_policy, live.kind === "package" ? { kind: "package" } : live.projection, job.id, candidate.locationId, job.deadline],
    );
    if (grant && live.kind === "line") await enqueueMarketplaceNotice(client, grant.id, org.id, grant.expires_at);
    await mark(grant ? "issued" : "skipped");
    return true;
  });
}

async function matchServiceCandidate(client: PoolClient, live: Extract<NonNullable<Awaited<ReturnType<typeof scope>>>, { kind: "line" }>,
  candidate: Candidate, anchor: Place, cutoff: Date) {
  const match = await supplierMatch(client, candidate.organizationId, live.line, true, cutoff);
  if (!match?.eligible) return;
  const branch = await lockCurrentBranch(client, candidate.locationId, live.line.category);
  if (branch && distanceWithinRadius(geodesicMetres(anchor, branch)) !== undefined &&
      operatingScopeEligible(live.projection, live.line.attributes, branch)) return match;
}

export async function runGeographicMatch() {
  const mode = geographicMode();
  if (!mode) return false;
  const leased = await leaseJob(mode);
  if (!leased) return false;
  if (leased.recovered) console.info("Geographic matching reclaimed an expired lease.");
  try {
    const job = leased.cohort_at ? leased : await initialize(leased);
    if (!job) return true;
    const batch = await transaction(client => client.query<Candidate>(
      `SELECT organization_id AS "organizationId",location_id AS "locationId" FROM geographic_match_candidate
       WHERE job_id = $1 AND anchor = 'service' AND status = 'pending'
       ORDER BY distance_metres, organization_id LIMIT $2`,
      [job.id, fixtureBatchSize()],
    ));
    for (const candidate of batch.rows) {
      if (!await processCandidate(job, candidate)) return true;
    }
    await transaction(async client => {
      if (!await activeLease(client, job) || !await scope(client, job)) return;
      const { rows: [result] } = await client.query<{ pending: boolean; issued: boolean }>(
        `SELECT coalesce(bool_or(status = 'pending'),false) AS pending,coalesce(bool_or(status = 'issued'),false) AS issued
         FROM geographic_match_candidate WHERE job_id = $1 AND anchor = 'service'`, [job.id],
      );
      if (result?.pending) {
        await client.query("UPDATE geographic_match_job SET lease_token = NULL, lease_until = NULL WHERE id = $1", [job.id]);
      } else {
        await finish(client, job, result?.issued ? "matched" : "no_match", result?.issued ? null : "no_eligible_supplier");
      }
    });
  } catch (error) {
    // Each pass reads durable candidate progress after claiming a fresh lease.
    // An unacknowledged commit can already have advanced that progress.
    if (error instanceof UnknownCommitOutcomeError) return true;
    await transaction(client => client.query(
      `UPDATE geographic_match_job SET attempts = attempts + 1, reason = 'worker_failure',
       status = CASE WHEN attempts >= 4 THEN 'failed' ELSE 'queued' END,
       lease_token = NULL,lease_until = NULL,next_attempt_at = statement_timestamp() + interval '5 seconds' * (attempts + 1)
       WHERE id = $1 AND lease_token = $2`, [leased.id, leased.lease_token],
    ));
    console.error("Geographic fixture matching will require retry or review.");
  }
  return true;
}
