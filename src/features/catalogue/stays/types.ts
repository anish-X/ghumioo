import type { CardMedia } from "@/components/marketplace/card-image";
import type { DestinationId } from "@/config/destinations";
import type { ListingIdentity } from "@/features/listings/identity";

export type StayKind = "hotel" | "heritage" | "guesthouse";

export interface StayRate {
  id: string;
  roomId: string;
  name: string;
  currency: "NPR";
  basis: "room-night";
  amountMinor: number;
  meal: "breakfast" | "room-only";
  cancellation?: string;
}

export interface StayRoom {
  id: string;
  name: string;
  type: string;
  maxGuests: number;
  maxAdults: number;
  beds?: string;
  childPolicy?: { maxChildren: number; maxAge: number };
  photos?: readonly CardMedia[];
  facilities?: readonly string[];
  rates: readonly [StayRate, ...StayRate[]];
}

export interface StayProperty extends ListingIdentity {
  name: string;
  destinationId: DestinationId;
  area: string;
  kind: StayKind;
  description: string;
  illustratedBy: CardMedia;
  photos?: readonly CardMedia[];
  amenities?: readonly string[];
  checkInPolicy?: string;
  checkOutPolicy?: string;
  policies?: readonly string[];
  rooms: readonly [StayRoom, ...StayRoom[]];
}

export interface StayParty {
  rooms: number;
  adults: number;
  children: number;
}

export interface StayPreference extends StayParty {
  fromDate: string;
  toDate: string;
}

export interface StaySelection extends StayPreference {
  propertyId: string;
  roomId: string;
  rateId: string;
  nights: number;
  adultAllocation: number[];
  totalMinor: number;
}
