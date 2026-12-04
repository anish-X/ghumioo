import { marketplaceLinks } from "../../../config/marketplace-navigation";
import type { TransportSearchParams } from "@/features/catalogue/transport/search";
import type { TransportPlace } from "@/features/catalogue/transport/types";
import { charterHref, readCharterPreference } from "./search";
import type { CharterItinerary, CharterQuotationContext, CharterService } from "./types";

export const charterItineraryLabels = {
  "one-way": "One-way", return: "Return trip", "multi-day": "Multi-day trip", "multiple-stops": "Multiple stops",
} satisfies Record<CharterItinerary, string>;

export function readCharterItinerary(value: unknown): CharterItinerary | undefined {
  return (Object.keys(charterItineraryLabels) as CharterItinerary[]).find((key) => key === value);
}

export function charterPlanningHref(canonical: string, preference: Partial<CharterQuotationContext>, itinerary?: CharterItinerary) {
  const href = charterHref(canonical, preference);
  return itinerary && itinerary !== "one-way" ? `${href}${href.includes("?") ? "&" : "?"}itinerary=${itinerary}` : href;
}

export function readCharterQuotation(raw: TransportSearchParams, places: readonly TransportPlace[], services: readonly CharterService[]): CharterQuotationContext | undefined {
  if (raw.source !== "bus-rentals") return;
  const { preference } = readCharterPreference(raw, places);
  const listing = services.find(({ id }) => id === raw.listing);
  const vehicle = raw.vehicle === "minibus" || raw.vehicle === "coach" ? raw.vehicle : undefined;
  const itinerary = readCharterItinerary(raw.itinerary);
  return { ...preference, sourceCategory: "bus-rentals", sourceListingId: listing?.id, vehicle, itinerary };
}

export function charterQuotationHref({
  sourceListingId, vehicle, itinerary, origin, destination, fromDate, fromTime, passengers, bags
}: Partial<CharterQuotationContext> = {}) {
  const [path, query] = charterHref(marketplaceLinks.quotations.href, { origin, destination, fromDate, fromTime, passengers, bags }).split("?");
  const params = new URLSearchParams(query);
  params.set("source", "bus-rentals");
  if (sourceListingId) params.set("listing", sourceListingId);
  if (vehicle) params.set("vehicle", vehicle);
  if (itinerary) params.set("itinerary", itinerary);
  return `${path}?${params}`;
}
