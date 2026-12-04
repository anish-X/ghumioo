import type { CardMedia } from "@/components/marketplace/card-image";
import type { Category } from "@/config/categories";
import type { Destination } from "@/config/destinations";

export type RentalCategory = Extract<Category, { template: "rental" }>;

export interface RentalLocation {
  id: Destination["id"];
  label: string;
  region: string;
}

export interface RentalSpecifications {
  seats: number;
  transmission: string;
  bags?: number;
  fuel?: string;
  engineCc?: number;
  features?: readonly string[];
  equipment?: readonly string[];
}

export interface RentalTerms {
  rate: { unit: "day"; rounding: "started-24-hours"; currency: "NPR"; amountMinor: number };
  minimumMinutes?: number;
  maximumMinutes?: number;
  minimumAge?: number;
  refundableDepositMinor?: number;
  mileage?: string;
  fuel?: string;
  insurance?: string;
  eligibility?: string;
  handover?: string;
  cancellation?: string;
  operatorQuestions: string;
}

export interface RentalOption {
  id: string;
  vehicleClass: { id: string; label: string };
  representation: "vehicle-class" | "specific-vehicle";
  make?: string;
  model?: string;
  specifications: RentalSpecifications;
  terms: RentalTerms;
}

export interface RentalOffer {
  id: string;
  slug: string;
  category: RentalCategory;
  title: string;
  description: string;
  destination: Destination;
  pickup: RentalLocation;
  returns: readonly RentalLocation[];
  photos: readonly CardMedia[];
  supplierId?: string;
  option: RentalOption;
}

export interface RentalInterval {
  fromDate: string;
  fromTime: string;
  toDate: string;
  toTime: string;
}

export interface RentalPreference extends RentalInterval {
  origin: string;
  destination: string;
  age: number;
  licence: "" | "nepal" | "other";
}

export interface RentalSelection extends RentalPreference {
  listingId: string;
  optionId: string;
  quantity: 1;
  durationMinutes: number;
  billableUnits: number;
  unitAmountMinor: number;
  totalMinor: number;
  refundableDepositMinor?: number;
}
