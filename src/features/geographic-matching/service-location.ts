import { z } from "zod";
import { getDestination } from "@/config/destinations";
import type { OpportunityCategory } from "@/features/opportunities/contract";
import { draftPlaceSchema } from "@/features/travel-requests/draft";

export const serviceLocationLabels = {
  "hotels-stays": "Overnight stay location",
  transport: "Service pickup location",
  "self-drive-cars": "Vehicle pickup location",
  "bus-rentals": "First boarding location",
  "bike-scooter-rentals": "Vehicle pickup location",
  "tours-experiences": "Tour meeting location",
  adventure: "Activity launch location",
  wildlife: "Park or safari meeting location",
  "attraction-tickets": "Attraction location",
  "club-tickets": "Club venue",
  "mela-tickets": "Fair venue",
  "event-tickets": "Event venue",
  "swimming-pools": "Pool facility location",
  "spa-wellness": "Treatment location",
} satisfies Record<OpportunityCategory, string>;

const otherStopSchema = z.array(draftPlaceSchema).max(4);

export function serviceGeography(location: unknown, stops: unknown) {
  const place = draftPlaceSchema.safeParse(location).data;
  const anchor = place && !place.custom ? getDestination(place.known)?.id : undefined;
  const otherPlaces = stops == null ? [] : otherStopSchema.safeParse(stops).data
    ?.map(({ known, custom }) => !custom ? getDestination(known)?.id : undefined);
  const destinations = anchor && otherPlaces?.every(item => item !== undefined) ? [...new Set([anchor, ...otherPlaces])] : [];
  return { anchor, destinations };
}

export type VerifiedAnchorRecord = {
  revision: number;
  verified: boolean;
  retired: boolean;
  isBroadCentroid: boolean;
  verificationStatus?: string;
  provenance?: string;
};

export type CustomerMatchingAnchorResult = {
  scope: "package" | "independent";
  anchorRole: "trip_start" | "service_location";
  anchorKey: string | null;
  anchorRevision: number | null;
  eligible: boolean;
  reason?:
    | "custom_or_unknown_location"
    | "unverified_reference_location"
    | "retired_reference_location"
    | "broad_centroid_location"
    | "uncertain_reference_location"
    | "synthetic_provenance_ineligible";
};

/**
 * Resolves the matching anchor for a customer service line while preserving
 * all 15 approved combinations of Hotels & Stays, Transport, Bus Rentals, and
 * Tours & Experiences.
 *
 * - Any combination containing Tours & Experiences routes as one complete
 *   agency-managed package anchored strictly at the overall trip starting
 *   location (never substituting the tour meeting point).
 * - Combinations without Tours & Experiences route independently per service
 *   using that service's matching location (overnight stay / pickup / boarding).
 * - Unknown, custom-text-only, retired, uncertain, broad-centroid, synthetic,
 *   or unverified localities never silently produce matching-ready coordinates.
 */
export function resolveCustomerMatchingAnchor(input: {
  selectedCategories: readonly OpportunityCategory[];
  tripStartingLocation: unknown;
  serviceMatchingLocation: unknown;
  verifiedPlaceKeys?: ReadonlySet<string>;
  referencePlaces?: ReadonlyMap<string, VerifiedAnchorRecord>;
  requireRealWorldProvenance?: boolean;
}): CustomerMatchingAnchorResult {
  const includesTours = input.selectedCategories.includes("tours-experiences");
  const scope = includesTours ? "package" : "independent";
  const anchorRole = includesTours ? "trip_start" : "service_location";
  const rawPlace = includesTours ? input.tripStartingLocation : input.serviceMatchingLocation;
  const parsed = draftPlaceSchema.safeParse(rawPlace).data;
  const candidateKey = parsed && !parsed.custom ? getDestination(parsed.known)?.id ?? null : null;

  if (!candidateKey) {
    return { scope, anchorRole, anchorKey: null, anchorRevision: null, eligible: false, reason: "custom_or_unknown_location" };
  }

  if (input.referencePlaces) {
    const ref = input.referencePlaces.get(candidateKey);
    if (!ref) {
      return { scope, anchorRole, anchorKey: candidateKey, anchorRevision: null, eligible: false, reason: "unverified_reference_location" };
    }
    if (ref.retired) {
      return { scope, anchorRole, anchorKey: candidateKey, anchorRevision: null, eligible: false, reason: "retired_reference_location" };
    }
    if (ref.verificationStatus === "uncertain") {
      return { scope, anchorRole, anchorKey: candidateKey, anchorRevision: null, eligible: false, reason: "uncertain_reference_location" };
    }
    if (ref.isBroadCentroid) {
      return { scope, anchorRole, anchorKey: candidateKey, anchorRevision: null, eligible: false, reason: "broad_centroid_location" };
    }
    if (input.requireRealWorldProvenance && ref.provenance === "reviewed-synthetic-fixture") {
      return { scope, anchorRole, anchorKey: candidateKey, anchorRevision: null, eligible: false, reason: "synthetic_provenance_ineligible" };
    }
    if (!ref.verified || (ref.verificationStatus !== undefined && ref.verificationStatus !== "verified")) {
      return { scope, anchorRole, anchorKey: candidateKey, anchorRevision: null, eligible: false, reason: "unverified_reference_location" };
    }
    return { scope, anchorRole, anchorKey: candidateKey, anchorRevision: ref.revision, eligible: true };
  }

  if (!input.verifiedPlaceKeys?.has(candidateKey)) {
    return { scope, anchorRole, anchorKey: candidateKey, anchorRevision: null, eligible: false, reason: "unverified_reference_location" };
  }
  return { scope, anchorRole, anchorKey: candidateKey, anchorRevision: null, eligible: true };
}
