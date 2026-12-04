import type { CardMedia } from "@/components/marketplace/card-image";
import type { TransportPreference, TransportRoute } from "@/features/catalogue/transport/types";
import type { ListingIdentity } from "@/features/listings/identity";

export type CharterClass = "minibus" | "coach";

export interface CharterRoute extends TransportRoute {
  arrangement: "one-way";
}

export interface CharterVehicle {
  id: CharterClass;
  label: string;
  seats: number;
  bags?: number;
}

export interface CharterTerms {
  fare: { currency: "NPR"; basis: "per-trip"; amountMinor: number };
  driverIncluded?: true;
  summary: string;
}

export interface CharterService extends ListingIdentity {
  title: string;
  description: string;
  classification: "group-charter";
  routes: readonly [CharterRoute, ...CharterRoute[]];
  vehicle: CharterVehicle;
  terms: CharterTerms;
  media: CardMedia;
  supplierId?: string;
}

export type CharterPreference = TransportPreference;

export type CharterSelection =
  | { status: "example"; serviceId: string; vehicleOptionId: CharterClass; routeId: string;
      preference: CharterPreference; vehicles: 1; currency: "NPR"; totalMinor: number }
  | { status: "quotation-required" | "invalid"; reason: string };

export type CharterItinerary = "one-way" | "return" | "multi-day" | "multiple-stops";

export interface CharterQuotationContext extends CharterPreference {
  sourceCategory: "bus-rentals";
  sourceListingId?: string;
  vehicle?: CharterClass;
  itinerary?: CharterItinerary;
}

// The future private request form can enrich the validated link context.
export interface CharterQuotationDraft extends CharterQuotationContext {
  stops?: readonly { location: string; arrivalDate?: string; arrivalTime?: string }[];
  returnDate?: string;
  returnTime?: string;
  itineraryRequirements?: string;
  customerNotes?: string;
}
