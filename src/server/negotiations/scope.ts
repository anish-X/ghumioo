import "server-only";
import type { PoolClient } from "pg";
import { testOpportunityPolicy } from "@/features/opportunities/contract";
import { FoundationError, type Actor } from "@/server/auth/authorization";
import { lockOrganization } from "@/server/organizations/policy";
import { lockLiveOpportunity } from "@/server/quotations/authorization";

export const unavailable = () => new FoundationError("missing", "This conversation is unavailable.");

type Participant = { customerId: string; organizationId: string; opportunityId: string };
type Identity = { generation: number; active: boolean };

export async function lockIdentity(client: PoolClient, id: string) {
  const { rows: [identity] } = await client.query<Identity>(
    `SELECT decision_auth_generation AS generation, status = 'active' AND "emailVerified" AS active
     FROM "user" WHERE id = $1 FOR SHARE NOWAIT`, [id],
  );
  if (!identity) throw unavailable();
  return identity;
}

export async function lockNegotiationScope(client: PoolClient, actor: Actor, target: Participant) {
  const side = actor.id === target.customerId ? "traveller" : "supplier";
  const owner = await lockIdentity(client, target.customerId);
  if (!owner.active) throw unavailable();

  const actorGeneration = side === "traveller" ? owner.generation : (await lockIdentity(client, actor.id)).generation;
  const organization = await lockOrganization(client, target.organizationId, "read");
  let membershipGeneration: number | null = null;
  if (side === "supplier") {
    const { rows: [membership] } = await client.query<{ generation: number }>(
      `SELECT decision_auth_generation AS generation FROM organization_membership
       WHERE (organization_id, user_id) = ($1, $2) AND status = 'active' AND role IN ('owner', 'admin') FOR SHARE`,
      [organization.id, actor.id],
    );
    if (!membership) throw unavailable();
    membershipGeneration = membership.generation;
  }

  // A supplier actor needs their own live delegation. An organization can have
  // no current delegates temporarily without invalidating its underlying grant.
  const opportunity = await lockLiveOpportunity(client, organization, target.opportunityId, false);
  return { ...opportunity, ...target, side, ownerGeneration: owner.generation, actorGeneration, membershipGeneration, policy: testOpportunityPolicy } as const;
}

export async function assertNegotiationCurrent(client: PoolClient, expiresAt: Date, assertSessionCurrent: () => Promise<void>) {
  await assertSessionCurrent();
  const { rowCount } = await client.query("SELECT 1 WHERE clock_timestamp() < $1::timestamptz", [expiresAt]);
  if (!rowCount) throw unavailable();
}
