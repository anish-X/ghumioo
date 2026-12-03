import type { DestinationId } from "@/config/destinations";
import type { CardMedia } from "@/components/marketplace/card-image";
import type { FilterGroup } from "@/components/search/filters";

export type TicketIcon =
  | "landmark" | "gallery" | "trees" | "mountain" | "disc" | "music"
  | "mic" | "roof" | "tent" | "basket" | "food" | "palette" | "theater" | "trophy";

export interface TicketDestination {
  id: DestinationId;
  label: string;
  region: string;
  media: CardMedia;
}

export interface TicketListing {
  id: string;
  title: string;
  destination: string;
  venue: string;
  type: string;
  facet: string;
  admission: string;
  tier: string;
  terms: string;
  amountMinor: number;
  media: CardMedia;
}

export interface TicketContent {
  hero: CardMedia;
  description: string;
  metadataDescription: string;
  keywordLabel: string;
  placeholder: string;
  dateLabel: string;
  browseHeading: string;
  featuredHeading: string;
  destinationHeading: string;
  types: readonly { id: string; label: string; icon: TicketIcon }[];
  facet: FilterGroup;
  destinations: readonly TicketDestination[];
  listings: readonly TicketListing[];
  planning: string;
  photoCredits: readonly string[];
}
