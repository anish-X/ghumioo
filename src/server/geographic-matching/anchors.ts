import "server-only";
import type { PoolClient } from "pg";
import { getDestination } from "@/config/destinations";
import {
  resolveCustomerMatchingAnchor,
  serviceLocationLabels,
  type CustomerMatchingAnchorResult,
  type VerifiedAnchorRecord,
} from "@/features/geographic-matching/service-location";
import {
  packageOpportunityPolicy,
  serviceOpportunityPolicy,
  type OpportunityCategory,
} from "@/features/opportunities/contract";
import { draftPlaceSchema } from "@/features/travel-requests/draft";
import { consumerRoutingPolicy } from "@/features/travel-requests/routing-policy";
import { FoundationError } from "@/server/auth/authorization";

export type BoundAnchor = {
  key: string;
  revision: number;
};

export type ResolvedRealWorldAnchors =
  | {
      kind: "package";
      consentPolicy: typeof packageOpportunityPolicy;
      tourLineId: string;
      anchor: BoundAnchor;
    }
  | {
      kind: "independent";
      consentPolicy: typeof serviceOpportunityPolicy;
      lines: Array<{
        lineId: string;
        category: OpportunityCategory;
        anchor: BoundAnchor;
      }>;
    };

type ReferencePlaceRow = {
  place_key: string;
  revision: number;
  verified_at: Date | null;
  retired_at: Date | null;
  is_broad_centroid: boolean;
  verification_status: string;
  provenance: string;
  accuracy_basis: string;
  precision_metres: string | null;
};

function candidateKeyFromPlace(place: unknown): string | null {
  const parsed = draftPlaceSchema.safeParse(place).data;
  if (!parsed || parsed.custom) return null;
  return getDestination(parsed.known)?.id ?? null;
}

/**
 * Loads reference place metadata for candidate keys, prioritizing active verified
 * real-world rows while surfacing retired, uncertain, broad-centroid, unverified,
 * or synthetic-only records so `resolveCustomerMatchingAnchor` reports the exact reason.
 */
export async function loadReferenceAnchorMap(
  client: PoolClient,
  keys: readonly string[],
): Promise<Map<string, VerifiedAnchorRecord>> {
  const unique = [...new Set(keys.filter(Boolean))];
  const map = new Map<string, VerifiedAnchorRecord>();
  if (!unique.length) return map;

  const { rows } = await client.query<ReferencePlaceRow>(
    `SELECT place_key, revision, verified_at, retired_at, is_broad_centroid,
            verification_status, provenance, accuracy_basis, precision_metres::text
       FROM geographic_place
      WHERE place_key = ANY($1::text[])
      ORDER BY place_key,
        CASE
          WHEN provenance <> 'reviewed-synthetic-fixture'
               AND verified_at IS NOT NULL
               AND retired_at IS NULL
               AND verification_status = 'verified'
               AND NOT is_broad_centroid
               AND accuracy_basis <> 'unknown'
               AND precision_metres IS NOT NULL
               AND precision_metres > 0
               AND precision_metres <= 1000
            THEN 0
          WHEN provenance <> 'reviewed-synthetic-fixture'
            THEN 1
          ELSE 2
        END,
        revision DESC`,
    [unique],
  );

  for (const row of rows) {
    if (map.has(row.place_key)) continue;
    const precision = row.precision_metres === null ? null : Number(row.precision_metres);
    const precisionValid = precision !== null && Number.isFinite(precision) && precision > 0 && precision <= 1000;
    const accuracyValid = row.provenance === "reviewed-synthetic-fixture" || row.accuracy_basis !== "unknown";
    map.set(row.place_key, {
      revision: row.revision,
      verified: Boolean(row.verified_at) && precisionValid && accuracyValid,
      retired: Boolean(row.retired_at),
      isBroadCentroid: row.is_broad_centroid,
      verificationStatus: row.verification_status,
      provenance: row.provenance,
    });
  }

  return map;
}

export function formatUnavailableLocationIssue(
  category: OpportunityCategory,
  result: CustomerMatchingAnchorResult,
): string {
  const locationLabel =
    result.anchorRole === "trip_start" ? "Trip starting location" : serviceLocationLabels[category];
  const placeName = result.anchorKey ? getDestination(result.anchorKey)?.label ?? result.anchorKey : null;
  const target = placeName ? `${locationLabel} (${placeName})` : locationLabel;

  switch (result.reason) {
    case "broad_centroid_location":
      return `${target} is a broad region or district area and cannot be matched directly. Your draft is saved; choose a reviewed town or locality instead.`;
    case "uncertain_reference_location":
      return `${target} is under geographic review by Ghumioo. Keep your draft saved while it is verified, or choose another reviewed locality.`;
    case "retired_reference_location":
      return `${target} is no longer active for matching. Your draft is saved; choose a current reviewed locality.`;
    case "synthetic_provenance_ineligible":
    case "unverified_reference_location":
      return `${target} is not yet verified for geographic matching. Keep your draft saved while Ghumioo completes location verification, or choose a verified locality.`;
    case "custom_or_unknown_location":
    default:
      return `${locationLabel} must be a reviewed Nepal locality before submitting. Your draft is saved so you can select an available locality.`;
  }
}

/**
 * Resolves and row-locks (FOR SHARE) the exact verified real-world geographic
 * anchors for a travel request revision across all 15 approved category combinations.
 * Fails closed with an actionable draft-preserving message if any anchor is unverified,
 * retired, uncertain, broad-centroid, custom/unknown, or synthetic.
 */
export async function resolveAndLockRealWorldRequestAnchors(
  client: PoolClient,
  requestId: string,
  revision: number,
): Promise<ResolvedRealWorldAnchors> {
  const { rows: [trip] } = await client.query<{
    destination_id: string | null;
    destination: string;
    starting_location_id: string | null;
    starting_location: string;
  }>(
    `SELECT destination_id, destination, starting_location_id, starting_location
       FROM travel_request_revision
      WHERE request_id = $1 AND revision = $2`,
    [requestId, revision],
  );
  if (!trip) {
    throw new FoundationError("missing", "This travel request is unavailable.");
  }

  const { rows: services } = await client.query<{
    line_id: string;
    category_id: OpportunityCategory;
    matching_location: unknown;
  }>(
    `SELECT line_id, category_id, matching_location
       FROM travel_request_service
      WHERE request_id = $1 AND revision = $2
      ORDER BY position`,
    [requestId, revision],
  );

  const categories = services.map((line) => line.category_id);
  const routing = consumerRoutingPolicy(categories);
  if (routing.kind === "unsupported") {
    throw new FoundationError(
      "invalid",
      "Choose Hotels & Stays, Transport, Bus Rentals or Tours & Experiences for a custom quote.",
    );
  }

  const startingLocation = {
    known: trip.starting_location_id ?? "",
    custom: trip.starting_location ?? "",
  };

  const candidateKeys: string[] = [];
  const startKey = candidateKeyFromPlace(startingLocation);
  if (startKey) candidateKeys.push(startKey);
  for (const service of services) {
    const key = candidateKeyFromPlace(service.matching_location);
    if (key) candidateKeys.push(key);
  }

  const referencePlaces = await loadReferenceAnchorMap(client, candidateKeys);

  if (routing.kind === "tour" || routing.kind === "package") {
    const tourLine = services.find((line) => line.category_id === "tours-experiences");
    if (!tourLine) {
      throw new FoundationError("invalid", "Complete packages require a Tours & Experiences service.");
    }
    const anchorResult = resolveCustomerMatchingAnchor({
      selectedCategories: categories,
      tripStartingLocation: startingLocation,
      serviceMatchingLocation: tourLine.matching_location,
      referencePlaces,
      requireRealWorldProvenance: true,
    });
    if (!anchorResult.eligible || !anchorResult.anchorKey || anchorResult.anchorRevision === null) {
      throw new FoundationError("invalid", formatUnavailableLocationIssue("tours-experiences", anchorResult));
    }

    // Constituent services in a package still need canonical destination selection
    // so qualified agencies receive structured itinerary requirements.
    if (!trip.destination_id || !getDestination(trip.destination_id)) {
      throw new FoundationError(
        "invalid",
        "Primary destination must be a known Nepal destination before submitting a package. Your draft is saved.",
      );
    }
    for (const service of services) {
      if (!candidateKeyFromPlace(service.matching_location)) {
        throw new FoundationError(
          "invalid",
          `${serviceLocationLabels[service.category_id]} must use a known Nepal locality before submitting a package. Your draft is saved.`,
        );
      }
    }

    await lockVerifiedRealWorldAnchors(client, [{ key: anchorResult.anchorKey, revision: anchorResult.anchorRevision }]);
    return {
      kind: "package",
      consentPolicy: packageOpportunityPolicy,
      tourLineId: tourLine.line_id,
      anchor: { key: anchorResult.anchorKey, revision: anchorResult.anchorRevision },
    };
  }

  const resolvedLines: Array<{ lineId: string; category: OpportunityCategory; anchor: BoundAnchor }> = [];
  for (const service of services) {
    const anchorResult = resolveCustomerMatchingAnchor({
      selectedCategories: categories,
      tripStartingLocation: startingLocation,
      serviceMatchingLocation: service.matching_location,
      referencePlaces,
      requireRealWorldProvenance: true,
    });
    if (!anchorResult.eligible || !anchorResult.anchorKey || anchorResult.anchorRevision === null) {
      throw new FoundationError("invalid", formatUnavailableLocationIssue(service.category_id, anchorResult));
    }
    resolvedLines.push({
      lineId: service.line_id,
      category: service.category_id,
      anchor: { key: anchorResult.anchorKey, revision: anchorResult.anchorRevision },
    });
  }

  await lockVerifiedRealWorldAnchors(
    client,
    resolvedLines.map((line) => line.anchor),
  );
  return {
    kind: "independent",
    consentPolicy: serviceOpportunityPolicy,
    lines: resolvedLines,
  };
}

async function lockVerifiedRealWorldAnchors(client: PoolClient, anchors: readonly BoundAnchor[]) {
  const unique = new Map<string, BoundAnchor>();
  for (const anchor of anchors) {
    unique.set(`${anchor.key}:${anchor.revision}`, anchor);
  }
  const ordered = [...unique.values()].sort(
    (a, b) => a.key.localeCompare(b.key) || a.revision - b.revision,
  );
  for (const anchor of ordered) {
    const { rowCount } = await client.query(
      `SELECT 1
         FROM geographic_place
        WHERE place_key = $1
          AND revision = $2
          AND verified_at IS NOT NULL
          AND retired_at IS NULL
          AND verification_status = 'verified'
          AND NOT is_broad_centroid
          AND provenance <> 'reviewed-synthetic-fixture'
          AND accuracy_basis <> 'unknown'
          AND precision_metres IS NOT NULL
          AND precision_metres > 0
          AND precision_metres <= 1000
        FOR SHARE`,
      [anchor.key, anchor.revision],
    );
    if (!rowCount) {
      throw new FoundationError(
        "invalid",
        `The selected locality (${getDestination(anchor.key)?.label ?? anchor.key}) is no longer eligible for matching. Your draft is saved; review your location selection.`,
      );
    }
  }
}
