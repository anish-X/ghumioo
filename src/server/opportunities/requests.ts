import "server-only";
import { supportsConsumerQuotation } from "@/config/category-capabilities";
import type { PoolClient } from "pg";
import { z } from "zod";
import { opportunityCategory, opportunityConsentPolicies, packageOpportunityPolicy, projectionSchema, serviceDestinations, serviceOpportunityPolicy } from "@/features/opportunities/contract";
import { serviceGeography } from "@/features/geographic-matching/service-location";
import { serviceScheduleSchema } from "@/features/travel-requests/service-schedule";
import { attributesSchema } from "@/features/service-scope/contract";
import { FoundationError } from "@/server/auth/authorization";

export const opportunityRevision = z.number().int().min(1).max(1000);
export const unavailable = () => new FoundationError("missing", "This opportunity is unavailable.");

// The internal intake window starts at submission and ends before the exact
// departure day in Nepal. Flexible trips use only the submission window.
export const requestDeadlineSql = `COALESCE((SELECT max(consumer_line_deadline(q.updated_at,r.departure_date,l.service_schedule))
  FROM travel_request_service l WHERE (l.request_id,l.revision) = (q.id,q.revision) AND consumer_quote_category(l.category_id)),
  consumer_line_deadline(q.updated_at,r.departure_date,NULL))`;

// Joins using this predicate must bind the owner through the request, never the caller.
export const liveGrantOwnerSql = `owner_account.status = 'active' AND owner_account."emailVerified"
  AND owner_account.decision_auth_generation = g.customer_auth_generation`;

export type RequestProjectionInput = {
  destination: string | null; start: string | null; singleDestination: boolean;
  dateMode: "exact" | "flexible"; departure: string | null; returnDate: string | null; duration: number | null;
  adults: number; children: number; policy: (typeof opportunityConsentPolicies)[number] | null;
};

export const requestProjectionColumns = `r.destination_id AS destination, r.starting_location_id AS start,
  COALESCE(r.preferences->'additionalDestinations' = '[]'::jsonb, r.preferences->'additionalDestinations' IS NULL)
    AND NOT EXISTS (
      SELECT 1 FROM travel_request_stop s
      WHERE (s.request_id, s.revision) = (q.id, q.revision) AND s.location_id IS DISTINCT FROM r.destination_id
    ) AS "singleDestination",
  r.date_mode AS "dateMode", to_char(r.departure_date, 'YYYY-MM-DD') AS departure,
  to_char(r.return_date, 'YYYY-MM-DD') AS "returnDate", r.duration, r.adults, r.children, c.policy_version AS policy`;

export async function lockRequestOwner(client: PoolClient, requestId: string) {
  const { rows: [owner] } = await client.query<{ generation: number }>(
    `SELECT u.decision_auth_generation AS generation FROM travel_request q
     JOIN "user" u ON u.id = q.customer_id WHERE q.id = $1 AND u.status = 'active' AND u."emailVerified"
     FOR SHARE OF u`, [requestId],
  );
  if (!owner) throw unavailable();
  return owner.generation;
}

export async function requestScope(client: PoolClient, id: string, lock: boolean | "share", owner?: string) {
  const { rows: [request] } = await client.query<RequestProjectionInput & {
    revision: number; budgetMinor: number | null; status: "draft" | "submitted" | "cancelled"; open: boolean; deadline: Date; consent: "granted" | "withdrawn" | "expired" | null;
    travellers: number; hasTours: boolean;
  }>(
    `SELECT q.revision, q.status, r.budget_minor::float8 AS "budgetMinor", q.status = 'submitted' AND ${requestDeadlineSql} > clock_timestamp() AS open,
       ${requestDeadlineSql} AS deadline, ${requestProjectionColumns}, r.adults + r.children AS travellers,
       EXISTS (SELECT 1 FROM travel_request_service l WHERE (l.request_id, l.revision) = (q.id, q.revision)
         AND l.category_id = 'tours-experiences') AS "hasTours",
       CASE WHEN c.withdrawn_at IS NOT NULL THEN 'withdrawn'
            WHEN c.expires_at <= clock_timestamp() THEN 'expired'
            WHEN c.request_id IS NOT NULL THEN 'granted' END AS consent
     FROM travel_request q JOIN travel_request_revision r ON (r.request_id, r.revision) = (q.id, q.revision)
     LEFT JOIN travel_opportunity_consent c ON (c.request_id, c.revision) = (q.id, q.revision) AND c.policy_version = ANY($2::text[]) AND c.granted_by = q.customer_id
     WHERE q.id = $1 AND ($3::text IS NULL OR q.customer_id = $3)
     ${lock === "share" ? "FOR SHARE OF q" : lock ? "FOR UPDATE OF q" : ""}`,
    [id, opportunityConsentPolicies, owner ?? null],
  );
  if (!request) throw unavailable();
  return request;
}

export type RequestLineInput = {
  line_id: string; category_id: string; quantity: number;
  locations: unknown; attributes: unknown; matching_location: unknown; service_schedule: unknown;
  required?: boolean;
};

export async function requestLines(client: PoolClient, id: string, request: Awaited<ReturnType<typeof requestScope>>) {
  const { rows } = await client.query<RequestLineInput>(
    `SELECT line_id, category_id, quantity, required, locations, attributes, matching_location, service_schedule FROM travel_request_service
     WHERE (request_id, revision) = ($1, $2) ORDER BY position`, [id, request.revision],
  );
  return rows.map(line => projectRequestLine(line, request)).filter(line => line !== null);
}

export function projectRequestLine(line: RequestLineInput, request: RequestProjectionInput) {
  const category = opportunityCategory.safeParse(line.category_id).data;
  if (!category || !supportsConsumerQuotation(category)) return null;
  const service = request.policy === serviceOpportunityPolicy || request.policy === packageOpportunityPolicy
    ? serviceGeography(line.matching_location, line.locations) : undefined;
  const destinations = service?.destinations ?? serviceDestinations(category, line.locations, request.destination, request.start, request.singleDestination);
  const schedule = serviceScheduleSchema.safeParse(line.service_schedule).data;
  if (line.service_schedule !== null && !schedule) return null;
  const attributes = attributesSchema.safeParse(line.attributes ?? {}).data;
  if (request.policy === packageOpportunityPolicy && !attributes) return null;
  const party = schedule?.party ?? { adults: request.adults, children: request.children };
  const dates = schedule?.dates ? (schedule.dates.mode === "exact"
    ? { mode: "exact", start: schedule.dates.start, end: schedule.dates.end || null }
    : schedule.dates) : request.dateMode === "exact"
    ? { mode: "exact", start: request.departure, end: request.returnDate }
    : { mode: "flexible", durationDays: request.duration };
  const projection = projectionSchema.safeParse({
    category, quantity: line.quantity, destinations, travellers: party.adults + party.children, dates,
    ...(schedule ? { schedule: {
      ...(schedule.dates?.mode === "exact" ? { dated: true, ...(schedule.dates.time ? { time: schedule.dates.time } : {}) } : {}),
      ...(schedule.party && (category === "hotels-stays" || category === "tours-experiences") ? { party } : {}),
      ...(schedule.hours ? { hours: schedule.hours } : {}),
      ...(schedule.dates?.mode === "flexible" ? { durationDays: schedule.dates.durationDays } : {}),
    } } : {}),
  }).data;
  return { id: line.line_id, category, party, matchingLocation: service?.anchor, rawMatchingLocation: line.matching_location, quantity: line.quantity, required: line.required, destinations, projection,
    attributes: attributes ?? {} };
}
