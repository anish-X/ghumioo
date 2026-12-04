import { marketplaceLinks } from "../../../config/marketplace-navigation";
import type { TransportSearchParams } from "@/features/catalogue/transport/search";
import type { TransportPlace } from "@/features/catalogue/transport/types";
import { charterHref, readCharterPreference } from "./search";
import type { CharterItinerary, CharterQuotationContext, CharterService } from "./types";

const itineraryTypes: readonly CharterItinerary[] = ["one-way", "return", "multi-day", "multiple-stops"];

export function readCharterQuotation(raw: TransportSearchParams, places: readonly TransportPlace[], services: readonly CharterService[]): CharterQuotationContext | undefined {
  if (raw.source !== "bus-rentals") return;
  const { preference } = readCharterPreference(raw, places);
  const listing = services.find(({ id }) => id === raw.listing);
  const vehicle = raw.vehicle === "minibus" || raw.vehicle === "coach" ? raw.vehicle : undefined;
  const itinerary = itineraryTypes.find((value) => value === raw.itinerary);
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
