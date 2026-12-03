import type { CardMedia } from "@/components/marketplace/card-image";
import type { FilterGroup } from "@/components/search/filters";

export interface MobilityPlace {
  id: string;
  label: string;
  region: string;
}

export interface MobilityListing {
  id: string;
  title: string;
  origin: string;
  destination?: string;
  alternateReturn?: string;
  reversible?: boolean;
  filters: readonly string[];
  seats: number;
  bags?: number;
  transmission?: string;
  minimumAge?: number;
  amountMinor: number;
  media: CardMedia;
  terms: string;
}

export interface MobilityContent {
  description: string;
  metadataDescription: string;
  featuredHeading: string;
  discoveryHeading: string;
  hero: CardMedia;
  places: readonly MobilityPlace[];
  listings: readonly MobilityListing[];
  filters: readonly FilterGroup[];
  discovery: readonly { label: string; description: string; origin: string; destination?: string; media: CardMedia }[];
  planning: string;
  photoCredits: readonly string[];
}
