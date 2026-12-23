import "server-only";
import { z } from "zod";
import { packageOpportunityPolicy } from "@/features/opportunities/contract";
import { currentOperator, FoundationError, operatorAssurance, requirePlatformAccess, requireUnconflictedOperator, withActor } from "@/server/auth/authorization";
import { operatorEnvironment } from "@/server/auth/operator-environment";
import { foundationConfig } from "@/server/database/environment";
import { resolveAndLockRealWorldRequestAnchors } from "@/server/geographic-matching/anchors";
import { verifiedPlace } from "@/server/geographic-matching/geography";
import { parse } from "@/server/organizations/policy";
import { readHostedToursPilot } from "@/server/travel-requests/hosted-tours-pilot";
import { packageItinerary } from "./packages";
import { requireOpportunityOrigin } from "./policy";
import { opportunityRevision, requestScope, unavailable } from "./requests";

const scopeInput = z.strictObject({ requestId: z.uuid(), revision: opportunityRevision });

export function readHostedToursPackageScope(env: NodeJS.ProcessEnv, config: ReturnType<typeof foundationConfig>, now = Date.now()) {
  if (env.GHUMIOO_HOSTED_TOURS_PACKAGE_SCOPE_ENABLED !== "true") return;
  const operator = operatorEnvironment(config, env);
  if (operator?.mode !== "totp" || !operator.totp) return;
  return readHostedToursPilot(env, config, now);
}

/** Explicit operator mutation. The result conveys only the admitted scope identity. */
export async function materializeHostedToursPackageScope(headers: Headers, rawInput: unknown) {
  const pilot = readHostedToursPackageScope(process.env, foundationConfig());
  if (!pilot) throw unavailable();
  requireOpportunityOrigin(headers);
  const { requestId, revision } = parse(scopeInput, rawInput);

  return withActor(headers, async (client, actor, assertSessionCurrent) => {
    const operator = await currentOperator(client, actor);
    if (operator?.mode !== "totp" || !operator.totp) throw unavailable();
    if (!await operatorAssurance(client, operator, "recent")) {
      throw new FoundationError("operator_mfa", "Verify your authenticator app again to continue.", "recent");
    }
    await requireUnconflictedOperator(client, actor);
    const { rows: [grant] } = await client.query<{ allowed: boolean }>(
      `SELECT public.lock_hosted_tours_package_scope_grant($1,$2,$3,$4) AS allowed`,
      [pilot.generation, actor.id, operator.grantId, operator.generation],
    );
    if (grant?.allowed !== true) throw unavailable();

    // Take the request lock before reading consent. Withdrawal and replacement
    // use the same row and can commit before this operation obtains it.
    const { rows: [owner] } = await client.query<{ customer_id: string }>(
      `SELECT customer_id FROM travel_request WHERE (id,revision,status)=($1,$2,'submitted') FOR UPDATE`, [requestId, revision],
    );
    if (!owner || owner.customer_id === actor.id || !pilot.travellerIds.includes(owner.customer_id)) throw unavailable();
    const request = await requestScope(client, requestId, false, owner.customer_id);
    if (!request.open || !request.hasTours || request.policy !== packageOpportunityPolicy || request.consent !== "granted") throw unavailable();

    const bound = await resolveAndLockRealWorldRequestAnchors(client, requestId, revision).catch((error: unknown) => {
      if (error instanceof FoundationError) throw unavailable();
      throw error;
    });
    if (bound.kind !== "package" || !pilot.tripStarts.some(({ key, revision }) =>
      key === bound.anchor.key && revision === bound.anchor.revision)) throw unavailable();

    const { rows: [clock] } = await client.query<{ now: Date }>("SELECT clock_timestamp() AS now");
    const anchor = clock && await verifiedPlace(client, bound.anchor.key, clock.now, {
      revision: bound.anchor.revision, provenanceMode: "real_world", lock: true,
    });
    const itinerary = await packageItinerary(client, requestId, request, bound.tourLineId);
    if (!anchor || itinerary?.start !== anchor.key) throw unavailable();

    // PostgreSQL verifies the protected consent binding, evidence, authority,
    // exact session assurance and grant again and inserts scope and audit together.
    const { rows: [scope] } = await client.query<{ materialized: boolean }>(
      `SELECT public.materialize_hosted_tours_package_scope($1,$2,$3,$4,$5,$6,$7,$8) AS materialized`,
      [requestId, revision, operator.sessionId, pilot.id, pilot.generation, pilot.fingerprint, anchor.key, anchor.revision],
    );
    if (scope?.materialized !== true) throw unavailable();
    await requirePlatformAccess(client, actor, { assurance: "recent" });
    await assertSessionCurrent();
    if (readHostedToursPackageScope(process.env, foundationConfig())?.fingerprint !== pilot.fingerprint) throw unavailable();
    return { requestId, revision };
  });
}
