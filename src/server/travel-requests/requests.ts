import "server-only";
import { supportsConsumerQuotation } from "@/config/category-capabilities";
import { quotationScopeIssue } from "@/features/travel-requests/draft";
import type { PoolClient } from "pg";
import { z } from "zod";
import type { TransportSearchParams } from "@/features/catalogue/transport/search";
import { draftSchema, type RequestDraft } from "@/features/travel-requests/draft";
import { requestStatusLabels } from "@/features/travel-requests/planning";
import { limitAccountOperation } from "@/server/accounts/operation-limit";
import { audit } from "@/server/database/audit";
import { FoundationError, withActor } from "@/server/auth/authorization";
import { requireVerifiedContacts } from "@/server/auth/contact-authorization";
import { resolveAndLockRealWorldRequestAnchors } from "@/server/geographic-matching/anchors";
import { enqueueGeographicMatch } from "@/server/geographic-matching/matcher";
import { realWorldMatchingMode } from "@/server/geographic-matching/policy";
import { customerQuotationComparisonEnabled, requireOpportunityOrigin } from "@/server/opportunities/policy";
import { requestScope } from "@/server/opportunities/requests";
import { planningSeed } from "./seed";
import { requestSubmissionIssue, submissionEnabled } from "./submission";

type Status = keyof typeof requestStatusLabels;
const stateChange = z.enum(["submit", "cancel"]);
const uuid = z.uuid();
const version = z.number().int().min(1).max(1000);

type RequestHeader = {
  id: string;
  status: Status;
  revision: number;
  source: "planner" | "bus-rentals";
  sourceListingId: string | null;
  updatedAt: Date;
};

type RequestRow = RequestHeader & { draft: RequestDraft; replacementRevision: number | null };

const unavailable = () => new FoundationError("missing", "This travel request is unavailable.");
const stale = () => new FoundationError("conflict", "This request changed in another tab. Reload before making more changes.");

function parse<T>(schema: z.ZodType<T>, value: unknown) {
  const result = schema.safeParse(value);
  if (!result.success) {
    const issue = result.error.issues[0];
    const message = issue?.code === "custom" ? issue.message : "Check the travel request fields and try again.";
    throw new FoundationError("invalid", message);
  }
  return result.data;
}

const headerColumns = `q.id, q.status, q.revision, q.source, q.source_listing_id AS "sourceListingId", q.updated_at AS "updatedAt"`;

async function ownedRequest(client: PoolClient, customer: string, value: unknown, lock: boolean) {
  const id = uuid.safeParse(value);
  if (!id.success) throw unavailable();
  const { rows: [request] } = await client.query<RequestHeader>(
    `SELECT ${headerColumns} FROM travel_request q WHERE q.id = $1 AND q.customer_id = $2 ${lock ? "FOR UPDATE" : "FOR SHARE"}`,
    [id.data, customer],
  );
  if (!request) throw unavailable();
  return request;
}

async function readDraft(client: PoolClient, request: RequestHeader) {
  const key = [request.id, request.revision];
  const { rows: [record] } = await client.query<{ draft: Omit<RequestDraft, "stops" | "services"> }>(
    `SELECT preferences || jsonb_build_object(
       'destination', jsonb_build_object('known', coalesce(destination_id, ''), 'custom', destination),
       'startingLocation', jsonb_build_object('known', coalesce(starting_location_id, ''), 'custom', starting_location),
       'dateMode', date_mode, 'departure', coalesce(departure_date::text, ''), 'departureTime', coalesce(to_char(departure_time, 'HH24:MI'), ''),
       'returnDate', coalesce(return_date::text, ''), 'duration', duration, 'adults', adults, 'children', children,
       'budgetMinor', budget_minor, 'budgetMode', budget_mode, 'step', editor_step
     ) AS draft FROM travel_request_revision WHERE request_id = $1 AND revision = $2`, key,
  );
  if (!record) throw unavailable();
  const { rows: stops } = await client.query<RequestDraft["stops"][number]>(
    `SELECT jsonb_build_object('known', coalesce(location_id, ''), 'custom', location) AS location, day, details
     FROM travel_request_stop WHERE request_id = $1 AND revision = $2 ORDER BY position`, key,
  );
  const { rows: persistedServices } = await client.query<
    Omit<RequestDraft["services"][number], "attributes" | "locations" | "matchingLocation" | "schedule"> & {
      attributes: RequestDraft["services"][number]["attributes"] | null;
      locations: RequestDraft["services"][number]["locations"] | null;
      schedule: RequestDraft["services"][number]["schedule"] | null;
      matchingLocation: RequestDraft["services"][number]["matchingLocation"] | null;
    }
  >(
    `SELECT category_id AS category, quantity, required, preference, details, budget_minor::float8 AS "budgetMinor", attributes, locations, service_schedule AS schedule, matching_location AS "matchingLocation"
     FROM travel_request_service WHERE request_id = $1 AND revision = $2 ORDER BY position`, key,
  );
  const services = persistedServices.map(({ attributes, locations, matchingLocation, schedule, ...service }) => ({
    ...service, ...(attributes ? { attributes } : {}), ...(locations ? { locations } : {}), ...(matchingLocation ? { matchingLocation } : {}), ...(schedule ? { schedule } : {}),
  }));
  return { ...record.draft, stops, services };
}

async function writeRevision(client: PoolClient, id: string, revision: number, draft: RequestDraft) {
  const { destination, startingLocation, dateMode, departure, departureTime, returnDate, duration,
    adults, children, budgetMinor, budgetMode, step, stops, services, ...preferences } = draft;
  await client.query(
    `INSERT INTO travel_request_revision
       (request_id, revision, destination, destination_id, starting_location, starting_location_id, date_mode,
        departure_date, departure_time, return_date, duration, adults, children, budget_minor, budget_mode, editor_step, preferences)
     VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10, $11, $12, $13, $14, $15, $16, $17)`,
    [id, revision, destination.custom, destination.known || null, startingLocation.custom, startingLocation.known || null,
      dateMode, departure || null, departureTime || null, returnDate || null, duration, adults, children, budgetMinor, budgetMode, step, preferences],
  );
  for (const [index, { location, day, details }] of stops.entries()) {
    await client.query(`INSERT INTO travel_request_stop (request_id, revision, position, location, location_id, day, details)
      VALUES ($1, $2, $3, $4, $5, $6, $7)`, [id, revision, index + 1, location.custom, location.known || null, day, details]);
  }
  for (const [index, { category, quantity, required, preference, details, budgetMinor, attributes, locations, matchingLocation, schedule }] of services.entries()) {
    await client.query(`INSERT INTO travel_request_service
      (request_id, revision, position, category_id, quantity, required, preference, details, budget_minor, attributes, locations, matching_location, service_schedule)
      VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10, $11, $12, $13)`,
    [id, revision, index + 1, category, quantity, required, preference, details, budgetMinor, attributes ?? null, locations ? JSON.stringify(locations) : null, matchingLocation ?? null, schedule ?? null]);
  }
}

export function listTravelRequests(headers: Headers) {
  return withActor(headers, async (client, actor) => {
    const result = await client.query<RequestHeader & {
      destination: RequestDraft["destination"]; departure: string; returnDate: string; duration: number | null;
      travellers: number; budgetMinor: number | null;
    }>(
      `SELECT ${headerColumns},
         jsonb_build_object('known', coalesce(r.destination_id, ''), 'custom', r.destination) AS destination,
         coalesce(r.departure_date::text, '') AS departure, coalesce(r.return_date::text, '') AS "returnDate", r.duration,
         r.adults + r.children AS travellers, r.budget_minor::float8 AS "budgetMinor"
       FROM travel_request q JOIN travel_request_revision r ON (r.request_id, r.revision) = (q.id, q.revision)
       WHERE q.customer_id = $1 ORDER BY q.updated_at DESC, q.id`, [actor.id],
    );
    return result.rows;
  });
}

export function readLatestTravelDraft(headers: Headers) {
  return withActor(headers, async (client, actor) => {
    const { rows: [draft] } = await client.query<{ id: string; destination: RequestDraft["destination"] }>(
      `SELECT q.id, jsonb_build_object('known', coalesce(r.destination_id, ''), 'custom', r.destination) AS destination
       FROM travel_request q JOIN travel_request_revision r ON (r.request_id, r.revision) = (q.id, q.revision)
       WHERE q.customer_id = $1 AND q.status = 'draft'
       ORDER BY q.updated_at DESC, q.id LIMIT 1`, [actor.id],
    );
    return draft;
  });
}

export function readTravelRequest(headers: Headers, id: string): Promise<RequestRow> {
  return withActor(headers, async (client, actor) => {
    const request = await ownedRequest(client, actor.id, id, false);
    const replacement = customerQuotationComparisonEnabled() && request.status === "submitted"
      ? await replacementDraft(client, request) : null;
    return { ...request, draft: await readDraft(client, request), replacementRevision: replacement?.revision ?? null };
  });
}

export function createTravelRequest(headers: Headers, creation: unknown, query: TransportSearchParams) {
  return withActor(headers, async (client, actor) => {
    const key = parse(uuid, creation);
    // Serialize new requests for this customer before checking the cap, without upgrading their auth row lock.
    await client.query("SELECT pg_advisory_xact_lock(hashtextextended($1, 0))", [`travel_request_create:${actor.id}`]);
    const { rows: [existing] } = await client.query<{ id: string }>(
      "SELECT id FROM travel_request WHERE customer_id = $1 AND creation_key = $2", [actor.id, key],
    );
    if (existing) return existing.id;
    const { rows: [limit] } = await client.query<{ reached: boolean }>(
      "SELECT count(*) >= 100 AS reached FROM travel_request WHERE customer_id = $1 AND status = 'draft'", [actor.id],
    );
    if (limit?.reached) throw new FoundationError("limited", "You have 100 open drafts. Cancel one before starting another.");
    await limitAccountOperation(client, actor.id, "travel_request_create", 6, "Too many changes. Try again in a minute.");
    const seed = planningSeed(query);
    const { rows: [record] } = await client.query<{ id: string }>(
      `INSERT INTO travel_request (customer_id, creation_key, source, source_listing_id)
       VALUES ($1, $2, $3, $4) RETURNING id`, [actor.id, key, seed.source, seed.sourceListingId ?? null],
    );
    if (!record) throw unavailable();
    await writeRevision(client, record.id, 1, parse(draftSchema, seed.draft));
    return record.id;
  });
}

async function assertPackageRequestEditable(client: PoolClient, requestId: string) {
  const award = await client.query("SELECT 1 FROM consumer_package_acceptance WHERE request_id=$1",[requestId]);
  if (award.rowCount) throw new FoundationError("conflict","This trip has an accepted package. Changes and cancellation are unavailable at this stage.");
}

export async function saveTravelRequest(headers: Headers, id: string, value: unknown, expected: unknown, baseValue?: unknown) {
  if (baseValue !== undefined) requireReplacementAccess(headers);
  return withActor(headers, async (client, actor) => {
    const request = await ownedRequest(client, actor.id, id, true);
    if (baseValue !== undefined) await assertPackageRequestEditable(client,request.id);
    const working = baseValue === undefined
      ? (request.status === "draft" ? request : undefined)
      : (request.status === "submitted" && request.revision === parse(version, baseValue) ? await replacementDraft(client, request) : undefined);
    if (!working || working.revision !== parse(version, expected)) throw stale();
    const draft = parse(draftSchema, value);
    const scopeIssue = quotationScopeIssue(draft);
    if (scopeIssue) throw new FoundationError("invalid", scopeIssue);
    await limitAccountOperation(client, actor.id, "travel_request_save", 40, "Too many changes. Try again in a minute.");
    const revision = await nextRevision(client, request.id);
    await writeRevision(client, request.id, revision, draft);
    if (baseValue === undefined) {
      await client.query("UPDATE travel_request SET revision = $2, updated_at = clock_timestamp() WHERE id = $1", [request.id, revision]);
    } else {
      await client.query("UPDATE travel_request_replacement SET draft_revision = $2 WHERE request_id = $1", [request.id, revision]);
    }
    return { revision, draft };
  });
}

async function persistRealWorldSubmission(
  client: PoolClient,
  actor: Parameters<typeof audit>[1],
  requestId: string,
  revision: number,
  anchors: Awaited<ReturnType<typeof resolveAndLockRealWorldRequestAnchors>>,
) {
  const submitted = await requestScope(client, requestId, false, actor.id);
  if (!submitted.open) {
    throw new FoundationError("conflict", "This request deadline is no longer open for submission.");
  }
  const { rowCount } = await client.query(
    `INSERT INTO travel_opportunity_consent (request_id, revision, policy_version, granted_by, granted_at, expires_at)
     SELECT $1, $2, $3, $4, statement_timestamp(), $5::timestamptz WHERE $5 > statement_timestamp()`,
    [requestId, revision, anchors.consentPolicy, actor.id, submitted.deadline],
  );
  if (!rowCount) {
    throw new FoundationError("conflict", "Consent could not be recorded for this submitted revision.");
  }
  await enqueueGeographicMatch(
    client,
    requestId,
    revision,
    anchors.consentPolicy,
    submitted.deadline,
    actor.id,
    anchors,
  );
  await audit(client, actor, {
    type: "opportunity_consent",
    action: "granted",
    id: requestId,
    metadata: { revision, policy: anchors.consentPolicy },
  });
}

export function transitionTravelRequest(headers: Headers, id: string, operation: unknown, expected: unknown) {
  return withActor(headers, async (client, actor) => {
    const request = await ownedRequest(client, actor.id, id, true);
    const action = parse(stateChange, operation);
    if (action === "cancel" && request.status === "submitted") await assertPackageRequestEditable(client,request.id);
    const next = action === "submit" ? "submitted" : "cancelled";
    if (request.status === next) return request.id;
    if (request.revision !== parse(version, expected)) throw stale();
    if (request.status === "cancelled" || (action === "submit" && request.status !== "draft")) {
      throw new FoundationError("conflict", "This request cannot change to that status.");
    }
    let realWorldAnchors: Awaited<ReturnType<typeof resolveAndLockRealWorldRequestAnchors>> | undefined;
    if (action === "submit") {
      if (!submissionEnabled()) throw new FoundationError("forbidden", "Request submission is currently closed.");
      await requireVerifiedContacts(client, actor);
      const issue = requestSubmissionIssue(await readDraft(client, request));
      if (issue) throw new FoundationError("invalid", issue);
      if (realWorldMatchingMode()) {
        realWorldAnchors = await resolveAndLockRealWorldRequestAnchors(client, request.id, request.revision);
      }
      await limitAccountOperation(client, actor.id, "travel_request_submit", 4, "Too many changes. Try again in a minute.");
    }
    await client.query("UPDATE travel_request SET status = $2, updated_at = clock_timestamp() WHERE id = $1", [request.id, next]);
    if (action === "submit" && realWorldAnchors) {
      await persistRealWorldSubmission(client, actor, request.id, request.revision, realWorldAnchors);
    }
    if (action === "cancel" && request.status === "submitted") {
      await client.query("DELETE FROM travel_request_replacement WHERE request_id = $1", [request.id]);
    }
    await audit(client, actor, {
      type: "travel_request", action: next, id: request.id,
      metadata: { from: request.status, to: next, revision: request.revision },
    });
    return request.id;
  });
}

function requireReplacementAccess(headers?: Headers) {
  if (!customerQuotationComparisonEnabled()) throw unavailable();
  if (headers) requireOpportunityOrigin(headers);
}

async function nextRevision(client: PoolClient, id: string) {
  const { rows: [row] } = await client.query<{ revision: number }>(
    `SELECT max(revision) + 1 AS revision FROM travel_request_revision WHERE request_id = $1`, [id],
  );
  if (!row) throw unavailable();
  if (row.revision > 1000) throw new FoundationError("limited", "This request reached its revision limit.");
  return row.revision;
}

async function replacementDraft(client: PoolClient, request: RequestHeader) {
  const { rows: [cursor] } = await client.query<{ revision: number }>(
    `SELECT draft_revision AS revision FROM travel_request_replacement WHERE (request_id, base_revision) = ($1, $2)`,
    [request.id, request.revision],
  );
  return cursor ? { ...request, revision: cursor.revision } : null;
}

export async function readReplacementDraft(headers: Headers, id: string) {
  requireReplacementAccess();
  return withActor(headers, async (client, actor) => {
    const request = await ownedRequest(client, actor.id, id, false);
    const replacement = request.status === "submitted" ? await replacementDraft(client, request) : null;
    if (!replacement) throw unavailable();
    return { ...replacement, baseRevision: request.revision, draft: await readDraft(client, replacement) };
  });
}

const replacementCommand = z.discriminatedUnion("intent", [
  z.strictObject({ intent: z.literal("start"), base: version }),
  z.strictObject({ intent: z.enum(["discard", "submit"]), base: version, draft: version }),
]);

export async function changeReplacementDraft(headers: Headers, id: unknown, value: unknown) {
  requireReplacementAccess(headers);
  return withActor(headers, async (client, actor) => {
    const request = await ownedRequest(client, actor.id, id, true);
    const command = parse(replacementCommand, value);
    if (request.status !== "submitted" || request.revision !== command.base) throw stale();
    if (command.intent !== "discard") await assertPackageRequestEditable(client,request.id);
    const current = await replacementDraft(client, request);
    if (command.intent === "start") {
      if (current) return;
      await limitAccountOperation(client, actor.id, "travel_request_create", 6, "Too many changes. Try again in a minute.");
      const revision = await nextRevision(client, request.id);
      const original = await readDraft(client, request);
      await writeRevision(client, request.id, revision, parse(draftSchema, { ...original, services: original.services.filter(line => supportsConsumerQuotation(line.category)), step: 0 }));
      await client.query("INSERT INTO travel_request_replacement (request_id, base_revision, draft_revision) VALUES ($1, $2, $3)",
        [request.id, request.revision, revision]);
      await audit(client, actor, { type: "travel_request", action: "revision_started", id: request.id, metadata: { base: command.base, revision } });
      return;
    }
    if (!current || current.revision !== command.draft) throw stale();

    if (command.intent === "submit") {
      if (!submissionEnabled()) throw new FoundationError("forbidden", "Request submission is currently closed.");
      await requireVerifiedContacts(client, actor);
      const issue = requestSubmissionIssue(parse(draftSchema, await readDraft(client, current)));
      if (issue) throw new FoundationError("invalid", issue);
      const realWorldAnchors = realWorldMatchingMode()
        ? await resolveAndLockRealWorldRequestAnchors(client, request.id, current.revision)
        : undefined;
      await limitAccountOperation(client, actor.id, "travel_request_submit", 4, "Too many changes. Try again in a minute.");
      // Consent, grants, offers and preferences are tied to the former active revision.
      // Switching the pointer closes all of them in the same commit.
      await client.query("UPDATE travel_request SET revision = $2, updated_at = clock_timestamp() WHERE id = $1", [request.id, current.revision]);
      if (realWorldAnchors) {
        await persistRealWorldSubmission(client, actor, request.id, current.revision, realWorldAnchors);
      }
    }
    await client.query("DELETE FROM travel_request_replacement WHERE request_id = $1", [request.id]);
    await audit(client, actor, {
      type: "travel_request", action: command.intent === "submit" ? "revision_replaced" : "revision_discarded",
      id: request.id, metadata: { base: command.base, revision: current.revision },
    });
  });
}
