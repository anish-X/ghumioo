import type { CardMedia } from "@/components/marketplace/card-image";
import type { DestinationId } from "@/config/destinations";
import type { MobilityPlace } from "@/features/catalogue/mobility/types";
import type { ListingIdentity } from "@/features/listings/identity";

export interface TransportPlace extends MobilityPlace {
  kind: "city" | "airport";
  destinationId: DestinationId;
}

export interface TransportRoute {
  id: string;
  origin: TransportPlace;
  destination: TransportPlace;
}

export interface TransportOption {
  id: string;
  name: string;
  maxPassengers: number;
  maxBags: number;
  fare: { basis: "per-vehicle"; currency: "NPR"; amountMinor: number };
  pickupTerms: string;
}

export interface TransportService extends ListingIdentity {
  title: string;
  description: string;
  mode: "private-transfer";
  classification: { id: string; label: string };
  routes: readonly [TransportRoute, ...TransportRoute[]];
  options: readonly [TransportOption, ...TransportOption[]];
  media?: CardMedia;
}

export interface TransportPreference {
  origin: string;
  destination: string;
  fromDate: string;
  fromTime: string;
  passengers: number;
  bags: number;
}

export interface TransportSelection extends TransportPreference {
  serviceId: string;
  routeId: string;
  optionId: string;
  trip: "one-way";
  vehicles: 1;
  totalMinor: number;
}
