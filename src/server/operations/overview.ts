import "server-only";
import { hasPlatformAccess, requirePlatformAccess, withActor } from "@/server/auth/authorization";
import { testOpportunityAccessEnabled } from "@/server/opportunities/policy";
import { activeMatchingRuntime } from "@/server/geographic-matching/policy";
import { hasGeographicOperator } from "@/server/geographic-matching/workspaces";
import { quotationQueueCounts } from "@/server/quotations/oversight";

export function operationsOverview(headers: Headers) {
  return withActor(headers, async (client, actor) => {
    await requirePlatformAccess(client, actor, { factor: "webauthn-or-totp" });
    const { rows: [suppliers] } = await client.query<{ organizations: number; verificationPending: number; ineligible: number }>(
      `SELECT count(*)::int AS organizations,
         count(*) FILTER (WHERE verification_status = 'pending')::int AS "verificationPending",
         count(*) FILTER (WHERE eligibility_status = 'ineligible')::int AS ineligible
       FROM supplier_profile`,
    );
    const { rows: [applications] } = await client.query<{ pending: number; corrections: number }>(
      `SELECT count(*) FILTER (WHERE a.status IN ('submitted', 'under_review'))::int AS pending,
         count(*) FILTER (WHERE a.status = 'action_required')::int AS corrections
       FROM supplier_application a
       WHERE a.applicant_id <> $1 AND EXISTS (
         SELECT 1 FROM supplier_application_event e WHERE e.application_id = a.id AND e.action = 'submit'
       )`, [actor.id],
    );
    if (!suppliers || !applications) throw new Error("Operations overview counts unavailable.");
    if (!testOpportunityAccessEnabled()) return { suppliers, applications, intake: null, geographic: false, matchAttention: null, quotes: null };
    const { rows: [intake] } = await client.query<{ submitted: number; issued: number }>(
      `SELECT (SELECT count(*)::int FROM travel_request WHERE status = 'submitted') AS submitted,
         (SELECT count(*)::int FROM supplier_opportunity) AS issued`,
    );
    const geographic = Boolean(activeMatchingRuntime()) && await hasGeographicOperator(client, actor.id);
    const matchAttention = geographic ? (await client.query<{ count: number }>(
      `SELECT count(*)::int FROM geographic_match_job j
        JOIN travel_request r ON (r.id, r.revision) = (j.request_id, j.request_revision)
       WHERE r.status = 'submitted' AND j.status IN ('queued', 'failed') AND j.deadline > statement_timestamp()`,
    )).rows[0]?.count ?? 0 : null;
    const quotes = await hasPlatformAccess(client, actor) ? await quotationQueueCounts(client, actor.id) : null;
    return { suppliers, applications, intake: intake ?? null, geographic, matchAttention, quotes };
  });
}
