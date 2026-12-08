import "server-only";
import { timingSafeEqual } from "node:crypto";
import type { PoolClient } from "pg";
import { z } from "zod";
import { negotiationMessage } from "@/features/negotiations/content";
import { FoundationError, type Actor } from "@/server/auth/authorization";
import { audit } from "@/server/database/audit";
import { parse } from "@/server/organizations/policy";
import { issueCursor, limitNegotiationMessage, maxNegotiationMessages, negotiationMac, parseCursor, uuid, withNegotiation } from "./commands";
import { assertNegotiationCurrent, lockNegotiationScope, unavailable } from "./scope";

const commandFields = { conversationId: uuid, commandId: uuid };
const messageInput = z.strictObject({ ...commandFields, body: negotiationMessage });
const closeInput = z.strictObject({ ...commandFields, intent: z.enum(["end", "withdraw"]) });
const readInput = z.strictObject({ conversationId: uuid, cursor: z.string().max(47) });

type EntryKind = "message" | "ended" | "permission_withdrawn";
type Scope = Awaited<ReturnType<typeof lockNegotiationScope>>;
type Thread = { id: string; lastSequence: number; customerGeneration: number };
type Entry = { sequence: number; kind: EntryKind; side: Scope["side"]; body: string | null; createdAt: Date };
const pageSize = 30;
const conflict = (message: string) => new FoundationError("conflict", message);

async function threadState(client: PoolClient, id: string) {
  const { rows } = await client.query<{ kind: Exclude<EntryKind, "message"> }>(
    "SELECT kind FROM negotiation_entry WHERE conversation_id = $1 AND kind <> 'message'", [id],
  );
  return { ended: rows.some(({ kind }) => kind === "ended"), withdrawn: rows.some(({ kind }) => kind === "permission_withdrawn") };
}

async function scopedThread(client: PoolClient, actor: Actor, id: string, write: boolean) {
  const { rows: [target] } = await client.query<Pick<Scope, "customerId" | "organizationId" | "opportunityId">>(
    `SELECT n.customer_id AS "customerId", n.organization_id AS "organizationId", n.opportunity_id AS "opportunityId"
     FROM negotiation_conversation n WHERE n.id = $1 AND (n.customer_id = $2 OR EXISTS (
       SELECT 1 FROM organization_membership m WHERE (m.organization_id, m.user_id) = (n.organization_id, $2)
         AND m.status = 'active' AND m.role IN ('owner', 'admin')
     ))`, [id, actor.id],
  );
  if (!target) throw unavailable();

  const scope = await lockNegotiationScope(client, actor, target);
  const { rows: [thread] } = await client.query<Thread>(
    `SELECT id, last_sequence AS "lastSequence", customer_auth_generation AS "customerGeneration"
     FROM negotiation_conversation WHERE id = $1 ${write ? "FOR UPDATE" : "FOR SHARE"}`, [id],
  );
  if (!thread || thread.customerGeneration !== scope.ownerGeneration) throw unavailable();
  return { scope, thread, state: await threadState(client, id) };
}

async function commandReplay(
  client: PoolClient, id: string, actor: Actor, scope: Scope, commandId: string, fingerprint: Buffer,
) {
  const { rows: [existing] } = await client.query<{
    sequence: number; fingerprint: Buffer; actorGeneration: number; membershipGeneration: number | null;
  }>(
    `SELECT sequence, fingerprint, actor_auth_generation AS "actorGeneration", membership_auth_generation AS "membershipGeneration"
     FROM negotiation_entry WHERE (conversation_id, author_id, command_id) = ($1, $2, $3)`,
    [id, actor.id, commandId],
  );
  if (!existing) return;
  if (!timingSafeEqual(existing.fingerprint, fingerprint) || existing.actorGeneration !== scope.actorGeneration ||
      existing.membershipGeneration !== scope.membershipGeneration) {
    throw conflict("That command has already been used. Reload the conversation before retrying.");
  }
  return { sequence: existing.sequence };
}

async function appendEntry(
  client: PoolClient, actor: Actor, scope: Scope, thread: Pick<Thread, "id" | "lastSequence">,
  command: { id: string; fingerprint: Buffer; kind: EntryKind; body?: string },
) {
  const sequence = thread.lastSequence + 1;
  await client.query(
    `INSERT INTO negotiation_entry (conversation_id, sequence, kind, side, author_id, customer_id, organization_id,
       actor_auth_generation, membership_auth_generation, command_id, fingerprint, body)
     VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10, $11, $12)`,
    [thread.id, sequence, command.kind, scope.side, actor.id, scope.customerId, scope.organizationId,
      scope.actorGeneration, scope.membershipGeneration, command.id, command.fingerprint, command.body ?? null],
  );
  await client.query("UPDATE negotiation_conversation SET last_sequence = $2 WHERE id = $1", [thread.id, sequence]);
  return { sequence };
}

export async function startNegotiation(...request: [headers: Headers, input: unknown]): Promise<{ conversationId: string; sequence: number }> {
  void request;
  throw unavailable();
}

export async function sendNegotiationMessage(headers: Headers, input: unknown) {
  return withNegotiation(headers, true, async (client, actor, assertSessionCurrent) => {
    const { conversationId, commandId, body } = parse(messageInput, input, "Check your message and remove contact, payment or identifying details.");
    const { scope, thread, state } = await scopedThread(client, actor, conversationId, true);
    await assertNegotiationCurrent(client, scope.expiresAt, assertSessionCurrent);
    if (state.withdrawn) throw unavailable();
    const fingerprint = negotiationMac("command", ["send", conversationId, body]);
    const replay = await commandReplay(client, thread.id, actor, scope, commandId, fingerprint);
    if (replay) return replay;
    if (state.ended) throw conflict("This conversation has ended.");
    if (thread.lastSequence >= maxNegotiationMessages) throw conflict("This conversation has reached its message limit.");

    await limitNegotiationMessage(client, actor.id, scope.side === "supplier" ? scope.organizationId : undefined, false);
    await assertNegotiationCurrent(client, scope.expiresAt, assertSessionCurrent);
    const result = await appendEntry(client, actor, scope, thread, { id: commandId, fingerprint, kind: "message", body });
    await audit(client, actor, {
      type: "negotiation", action: "message_sent", id: thread.id, organizationId: scope.organizationId, metadata: { sequence: result.sequence },
    });
    return result;
  });
}

export async function closeNegotiation(headers: Headers, input: unknown) {
  return withNegotiation(headers, true, async (client, actor, assertSessionCurrent) => {
    const { conversationId, commandId, intent } = parse(closeInput, input);
    const { scope, thread, state } = await scopedThread(client, actor, conversationId, true);
    await assertNegotiationCurrent(client, scope.expiresAt, assertSessionCurrent);
    if (intent === "withdraw" && scope.side !== "traveller") throw unavailable();
    if (state.withdrawn && intent !== "withdraw") throw unavailable();
    const fingerprint = negotiationMac("command", [intent, conversationId]);
    const replay = await commandReplay(client, thread.id, actor, scope, commandId, fingerprint);
    if (replay) return replay;
    if (state.withdrawn) throw unavailable();
    if (state.ended && intent === "end") throw conflict("This conversation has ended.");
    const kind = intent === "end" ? "ended" : "permission_withdrawn";
    const result = await appendEntry(client, actor, scope, thread, { id: commandId, fingerprint, kind });
    await audit(client, actor, {
      type: "negotiation", action: kind, id: thread.id, organizationId: scope.organizationId, metadata: { sequence: result.sequence },
    });
    return result;
  });
}

export async function readNegotiation(headers: Headers, value: unknown, before?: unknown) {
  return withNegotiation(headers, false, async (client, actor, assertSessionCurrent) => {
    const id = parse(uuid, value, unavailable().message);
    const { scope, state } = await scopedThread(client, actor, id, false);
    await assertNegotiationCurrent(client, scope.expiresAt, assertSessionCurrent);
    if (state.withdrawn) throw unavailable();

    const cursorScope = { ...scope, id, actorId: actor.id };
    const boundary = before === undefined ? null : parseCursor(cursorScope, "before", before);
    const { rows } = await client.query<Entry>(
      `SELECT sequence, kind, side, body, created_at AS "createdAt" FROM negotiation_entry
       WHERE conversation_id = $1 AND ($2::smallint IS NULL OR sequence < $2) ORDER BY sequence DESC LIMIT $3`,
      [id, boundary, pageSize + 1],
    );
    const { rows: [receipt] } = await client.query<{ unread: number }>(
      `SELECT count(*)::int AS unread FROM negotiation_entry
       WHERE conversation_id = $1 AND side <> $2 AND sequence > COALESCE((
         SELECT sequence FROM negotiation_read_cursor WHERE (conversation_id, actor_id, actor_auth_generation) = ($1, $3, $4)
           AND membership_auth_generation IS NOT DISTINCT FROM $5
       ), 0)`, [id, scope.side, actor.id, scope.actorGeneration, scope.membershipGeneration],
    );
    const newest = rows[0];
    if (!newest) throw unavailable();
    const entries = rows.slice(0, pageSize).reverse();
    return {
      id, status: state.ended ? "ended" as const : "open" as const, viewerSide: scope.side,
      entries, unread: receipt?.unread ?? 0,
      readThrough: issueCursor(cursorScope, "read-through", newest.sequence),
      nextBefore: rows.length > pageSize ? issueCursor(cursorScope, "before", entries[0]!.sequence) : null,
    };
  });
}

export async function markNegotiationRead(headers: Headers, input: unknown) {
  return withNegotiation(headers, true, async (client, actor, assertSessionCurrent) => {
    const { conversationId, cursor } = parse(readInput, input);
    const { scope, thread, state } = await scopedThread(client, actor, conversationId, true);
    await assertNegotiationCurrent(client, scope.expiresAt, assertSessionCurrent);
    if (state.withdrawn) throw unavailable();
    const sequence = parseCursor({ ...scope, id: thread.id, actorId: actor.id }, "read-through", cursor);
    const { rows: [current] } = await client.query<{ sequence: number }>(
      `INSERT INTO negotiation_read_cursor AS r (conversation_id, actor_id, sequence, actor_auth_generation, membership_auth_generation)
       VALUES ($1, $2, $3, $4, $5)
       ON CONFLICT (conversation_id, actor_id) DO UPDATE SET
         sequence = CASE WHEN r.actor_auth_generation = EXCLUDED.actor_auth_generation
            AND r.membership_auth_generation IS NOT DISTINCT FROM EXCLUDED.membership_auth_generation
           THEN GREATEST(r.sequence, EXCLUDED.sequence) ELSE EXCLUDED.sequence END,
         actor_auth_generation = EXCLUDED.actor_auth_generation,
         membership_auth_generation = EXCLUDED.membership_auth_generation
       RETURNING sequence`,
      [thread.id, actor.id, sequence, scope.actorGeneration, scope.membershipGeneration],
    );
    if (!current) throw unavailable();
    return current;
  });
}
