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

export type CustomerMatchingAnchorResult = {
  scope: "package" | "independent";
  anchorKey: string | null;
  eligible: boolean;
  reason?: "custom_or_unknown_location" | "unverified_reference_location";
};

/**
 * Resolves the matching anchor for a customer service line while preserving
 * all 15 approved combinations of Hotels & Stays, Transport, Bus Rentals, and
 * Tours & Experiences. Any combination containing Tours & Experiences routes as
 * one complete agency-managed package anchored at the overall trip starting
 * location. Unknown, custom, retired, or unverified localities never silently
 * produce matching-ready coordinates.
 */
export function resolveCustomerMatchingAnchor(input: {
  selectedCategories: readonly OpportunityCategory[];
  tripStartingLocation: unknown;
  serviceMatchingLocation: unknown;
  verifiedPlaceKeys: ReadonlySet<string>;
}): CustomerMatchingAnchorResult {
  const includesTours = input.selectedCategories.includes("tours-experiences");
  const scope = includesTours ? "package" : "independent";
  const rawPlace = includesTours ? input.tripStartingLocation : input.serviceMatchingLocation;
  const parsed = draftPlaceSchema.safeParse(rawPlace).data;
  const candidateKey = parsed && !parsed.custom ? getDestination(parsed.known)?.id ?? null : null;

  if (!candidateKey) {
    return { scope, anchorKey: null, eligible: false, reason: "custom_or_unknown_location" };
  }
  if (!input.verifiedPlaceKeys.has(candidateKey)) {
    return { scope, anchorKey: candidateKey, eligible: false, reason: "unverified_reference_location" };
  }
  return { scope, anchorKey: candidateKey, eligible: true };
}
