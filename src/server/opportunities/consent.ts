import "server-only";
import { consumerQuotationScopeMessage } from "@/config/category-capabilities";
import { z } from "zod";
import type { PoolClient } from "pg";
import { opportunityConsentPolicies, packageOpportunityPolicy, serviceOpportunityPolicy, testOpportunityPolicy } from "@/features/opportunities/contract";
import { consumerRoutingPolicy } from "@/features/travel-requests/routing-policy";
import { limitAccountOperation } from "@/server/accounts/operation-limit";
import { FoundationError, withActor } from "@/server/auth/authorization";
import { requireVerifiedContacts } from "@/server/auth/contact-authorization";
import { resolveAndLockRealWorldRequestAnchors } from "@/server/geographic-matching/anchors";
import { enqueueGeographicMatch } from "@/server/geographic-matching/matcher";
import { activeMatchingRuntime, packageMatchingEnabled, realWorldMatchingMode } from "@/server/geographic-matching/policy";
import { audit } from "@/server/database/audit";
import { parse } from "@/server/organizations/policy";
import { requireOpportunityOrigin, requireTestOpportunityAccess, testOpportunityAccessEnabled } from "./policy";
import { opportunityRevision, requestLines, requestScope, unavailable } from "./requests";

async function activeConsentPolicy(client: PoolClient, id: string, revision: number) {
  if (!activeMatchingRuntime()) return testOpportunityPolicy;
  if (packageMatchingEnabled()) {
    const { rows } = await client.query<{ category_id: string }>(
      "SELECT category_id FROM travel_request_service WHERE (request_id,revision)=($1,$2)", [id,revision],
    );
    const routing = consumerRoutingPolicy(rows.map(row => row.category_id));
    if (routing.kind === "tour" || routing.kind === "package") return packageOpportunityPolicy;
  }
  return serviceOpportunityPolicy;
}

export function readOpportunityConsent(headers: Headers, value: unknown) {
  return withActor(headers, async (client, actor) => {
    const id = parse(z.uuid(), value);
    const request = await requestScope(client, id, false, actor.id);
    if (!testOpportunityAccessEnabled() && !(request.hasTours && request.status === "submitted" && request.policy)) return null;
    return { status: request.consent, open: request.open, revision: request.revision, policy: request.policy ?? await activeConsentPolicy(client,id,request.revision) };
  });
}

const consentInput = z.strictObject({
  id: z.uuid(), revision: opportunityRevision, policy: z.enum(opportunityConsentPolicies),
  decision: z.enum(["agree", "withdraw"]),
});

export function changeOpportunityConsent(headers: Headers, input: unknown) {
  requireOpportunityOrigin(headers);
  return withActor(headers, async (client, actor, assertSessionCurrent) => {
    const { id, revision, policy, decision } = parse(consentInput, input);
    const owned = await client.query(
      "SELECT 1 FROM travel_request WHERE id = $1 AND customer_id = $2 FOR UPDATE", [id, actor.id],
    );
    if (!owned.rowCount) throw unavailable();
    // Read the effective revision after the lock, including a replacement that committed while waiting.
    const current = await requestScope(client, id, false, actor.id);
    if (current.revision !== revision) throw new FoundationError("conflict", "This request changed. Reload to review the submitted revision.");
    const protectiveWithdrawal = decision === "withdraw" && current.hasTours && current.status === "submitted" && current.policy;
    if (!protectiveWithdrawal) requireTestOpportunityAccess();

    if (policy !== (current.policy ?? await activeConsentPolicy(client,id,revision))) {
      throw new FoundationError("conflict", "The sharing terms changed. Reload to review them.");
    }
    if (decision === "agree" && (!current.open || current.consent === "withdrawn" || current.consent === "expired")) {
      throw new FoundationError("conflict", "Consent is no longer available for this revision.");
    }
    if (decision === "agree" && !(await requestLines(client, id, current)).length) {
      throw new FoundationError("invalid", consumerQuotationScopeMessage);
    }
    if (decision === "agree" && current.consent === "granted") return;
    if (decision === "withdraw") {
      if (current.hasTours && (current.status !== "submitted" || !current.policy)) {
        throw new FoundationError("conflict", "Sharing consent is unavailable for this submitted revision.");
      }
      if (!current.consent || current.consent === "withdrawn") return;
      // Downstream writers share-lock this request and recheck this exact consent.
      // Changing consent closes live authorization without rewriting grants or locking jobs.
      const { rows: [event] } = await client.query<{ withdrawnAt: string }>(
        `UPDATE travel_opportunity_consent SET withdrawn_at = clock_timestamp()
         WHERE (request_id, revision, policy_version, granted_by) = ($1, $2, $3, $4) AND withdrawn_at IS NULL
         RETURNING withdrawn_at::text AS "withdrawnAt"`, [id, revision, policy, actor.id],
      );
      if (!event) throw new FoundationError("conflict", "Sharing consent changed. Reload to review the request.");
      await audit(client, actor, {
        type: "opportunity_consent", action: "withdrawn", id,
        metadata: { revision, policy, withdrawnAt: event.withdrawnAt },
      });
      await assertSessionCurrent();
      return;
    }

    await requireVerifiedContacts(client, actor);
    await limitAccountOperation(client, actor.id, "opportunity_consent", 8, "Too many consent changes. Try again in a minute.");
    const realWorldAnchors = realWorldMatchingMode()
      ? await resolveAndLockRealWorldRequestAnchors(client, id, revision)
      : undefined;
    if (realWorldAnchors && realWorldAnchors.consentPolicy !== policy) {
      throw new FoundationError("conflict", "The sharing terms changed. Reload to review them.");
    }
    const { rowCount } = await client.query(
      `INSERT INTO travel_opportunity_consent (request_id, revision, policy_version, granted_by, granted_at, expires_at)
       SELECT $1, $2, $3, $4, statement_timestamp(), $5::timestamptz WHERE $5 > statement_timestamp()`,
      [id, revision, policy, actor.id, current.deadline],
    );
    if (!rowCount) throw new FoundationError("conflict", "Consent is no longer available for this revision.");
    if (policy !== testOpportunityPolicy) {
      await enqueueGeographicMatch(client, id, revision, policy, current.deadline, actor.id, realWorldAnchors);
    }
    await audit(client, actor, {
      type: "opportunity_consent", action: "granted", id, metadata: { revision, policy },
    });
  });
}
