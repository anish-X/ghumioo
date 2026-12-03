import type { DestinationId } from "@/config/destinations";
import type { CardMedia } from "@/components/marketplace/card-image";
import type { FilterGroup } from "@/components/search/filters";

export type LeisureIcon = "waves" | "sun" | "building" | "clock" | "hand" | "leaf" | "flower" | "sparkles";
export type DayPeriod = "morning" | "afternoon" | "evening";

interface ServiceExample {
  id: string;
  title: string;
  destination: string;
  area: string;
  format: string;
  periods: readonly DayPeriod[];
  maxGuests: number;
  amountMinor: number;
  media: CardMedia;
  terms: string;
}

export interface PoolExample extends ServiceExample {
  kind: "pool";
  access: "day-pass" | "timed-entry";
  childAmountMinor?: number;
}

export interface WellnessExample extends ServiceExample {
  kind: "wellness";
  duration: number;
  inclusions: string;
}

export type LeisureExample = PoolExample | WellnessExample;

export interface LeisureContent {
  hero: CardMedia;
  description: string;
  metadataDescription: string;
  keywordLabel: string;
  placeholder: string;
  browseHeading: string;
  featuredHeading: string;
  destinationHeading: string;
  formats: readonly { id: string; label: string; icon: LeisureIcon }[];
  facet: FilterGroup;
  destinations: readonly { id: DestinationId; label: string; region: string; media: CardMedia }[];
  examples: readonly LeisureExample[];
  planning: string;
  photoCredits: readonly string[];
}
