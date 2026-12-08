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
