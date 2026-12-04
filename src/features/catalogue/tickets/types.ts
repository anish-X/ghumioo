import type { DestinationId } from "@/config/destinations";
import type { CardMedia } from "@/components/marketplace/card-image";
import type { FilterGroup } from "@/components/search/filters";
import type { TicketFixtureDetail, TicketSchedule } from "./packages";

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
  destination: DestinationId;
  venue: string;
  type: string;
  facet: string;
  admission: string;
  tier: string;
  terms: string;
  amountMinor: number;
  media: CardMedia;
  detail: TicketFixtureDetail;
}

interface TicketCatalogueContent {
  hero: CardMedia;
  description: string;
  metadataDescription: string;
  keywordLabel: string;
  placeholder: string;
  formatLabel: string;
  resultsDescription: string;
  relatedHeading: string;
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

export type TicketContent = TicketCatalogueContent & (
  | { dateLabel: string; schedule?: never; collectionHeading?: never }
  | { dateLabel?: never; schedule: TicketSchedule; collectionHeading: string }
);
