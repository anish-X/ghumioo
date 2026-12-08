import "server-only";
import { createHmac, timingSafeEqual } from "node:crypto";
import { setTimeout as delay } from "node:timers/promises";
import type { PoolClient } from "pg";
import { z } from "zod";
import { FoundationError, withActor, type Actor } from "@/server/auth/authorization";
import { foundationConfig } from "@/server/database/environment";
import { requireOpportunityOrigin } from "@/server/opportunities/policy";
import { negotiationEnabled } from "./policy";
import { unavailable } from "./scope";

export const uuid = z.uuid().transform((id) => id.toLowerCase());
export const openingNotice = "negotiation-opening-v1";
export const maxNegotiationMessages = 200;

export async function withNegotiation<T>(
  headers: Headers, write: boolean, work: (client: PoolClient, actor: Actor,
    assertSessionCurrent: () => Promise<void>) => Promise<T>,
): Promise<T> {
  if (!negotiationEnabled()) throw unavailable();
  if (write) requireOpportunityOrigin(headers);
  for (let attempt = 0; ; attempt++) {
    try {
      return await withActor(headers, async (client, actor, assertSessionCurrent) => {
        await client.query("SET LOCAL lock_timeout = '1200ms'");
        return work(client, actor, assertSessionCurrent);
      });
    } catch (error) {
      const code = (error as { code?: string } | null)?.code;
      if (code !== "55P03" && code !== "40P01" && code !== "40001") throw error;
      if (attempt >= 2) throw new FoundationError("conflict", "The conversation is busy. Retry your request.");
      await delay(30 * (attempt + 1) + Math.random() * 30);
    }
  }
}

export function negotiationMac(purpose: "command" | "cursor", fields: unknown[]) {
  const settings = foundationConfig();
  if (!settings) throw unavailable();
  return createHmac("sha256", settings.BETTER_AUTH_SECRET)
    .update(JSON.stringify(["negotiation-v1", purpose, fields])).digest();
}

type CursorScope = {
  id: string; actorId: string; actorGeneration: number; membershipGeneration: number | null;
};
type CursorPurpose = "before" | "read-through";

export function issueCursor(scope: CursorScope, purpose: CursorPurpose, sequence: number) {
  const { id, actorId, actorGeneration, membershipGeneration } = scope;
  const signature = negotiationMac("cursor", [id, actorId, actorGeneration, membershipGeneration, purpose, sequence]);
  return `${sequence}.${signature.toString("base64url")}`;
}

export function parseCursor(scope: CursorScope, purpose: CursorPurpose, value: unknown) {
  const invalid = new FoundationError("invalid", "This conversation cursor is invalid.");
  const result = typeof value === "string" && value.length <= 47 && /^([1-9][0-9]{0,2})\.([A-Za-z0-9_-]{43})$/.exec(value);
  if (!result || result[0] !== value) throw invalid;
  const sequence = Number(result[1]);
  if (sequence > maxNegotiationMessages + 2 || !timingSafeEqual(Buffer.from(issueCursor(scope, purpose, sequence)), Buffer.from(String(value)))) {
    throw invalid;
  }
  return sequence;
}

async function lockQuota(client: PoolClient, scope: "actor" | "organization", id: string) {
  await client.query("SELECT pg_advisory_xact_lock(hashtextextended($1, 0))", [`negotiation:${scope}:${id}`]);
}

export async function limitNegotiationMessage(
  client: PoolClient, actorId: string, organizationId: string | undefined, opening: boolean,
) {
  // Acquire the actor quota before the organization quota in every transaction.
  // Count after locking so concurrent sends see previously committed entries.
  await lockQuota(client, "actor", actorId);
  if (organizationId) await lockQuota(client, "organization", organizationId);
  const { rows: [quota] } = await client.query<{ messages: boolean; starts: boolean; team: boolean }>(
    `SELECT
       (SELECT count(*) >= 10 FROM negotiation_entry
        WHERE author_id = $1 AND kind = 'message' AND created_at > statement_timestamp() - interval '1 minute') AS messages,
       $3::boolean AND (SELECT count(*) >= 3 FROM negotiation_conversation
        WHERE customer_id = $1 AND created_at > statement_timestamp() - interval '1 hour') AS starts,
       (SELECT count(*) >= 25 FROM negotiation_entry
        WHERE organization_id = $2 AND kind = 'message' AND side = 'supplier'
          AND created_at > statement_timestamp() - interval '1 minute') AS team`,
    [actorId, organizationId ?? null, opening],
  );
  if (quota?.starts) throw new FoundationError("limited", "You can start three conversations per hour. Try again later.");
  if (quota?.messages || quota?.team) throw new FoundationError("limited", "Too many messages. Try again in a minute.");
}
