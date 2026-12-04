import type { DestinationId } from "@/config/destinations";
import type { CardMedia } from "@/components/marketplace/card-image";
import type { FilterGroup } from "@/components/search/filters";
import type { DestinationOption } from "@/components/search/destination-selector";
import type { SearchOption } from "@/components/search/search-fields";
import type { Category } from "@/config/categories";

export type ExperienceCategory = Extract<Category, { template: "experience" }>;

export type ExperienceIcon =
  | "landmark" | "walk" | "compass" | "village"
  | "mountain" | "waves" | "bike" | "car" | "bird" | "trees" | "boat";

export interface ExperienceDestination extends DestinationOption {
  id: DestinationId;
  media: CardMedia;
}

export interface ExperienceListing {
  id: string;
  title: string;
  destination: DestinationId;
  activity: string;
  duration: string;
  durationMinutes: number;
  maxGuests: number;
  media: CardMedia;
  amountMinor: number;
  filters: readonly string[];
  description: string;
  terms: string;
}

export interface ExperienceCategoryContent {
  description: string;
  metadataDescription: string;
  keywordPlaceholder: string;
  hero: CardMedia;
  activityHeading: string;
  activities: readonly (SearchOption & { icon: ExperienceIcon })[];
  destinationHeading: string;
  destinations: readonly ExperienceDestination[];
  listingHeading: string;
  listings: readonly ExperienceListing[];
  filters: readonly FilterGroup[];
  planning: { title: string; description: string };
  photoCredits: readonly string[];
}

export interface ExperienceDetailFixture {
  id: string;
  slug: string;
  packageName: string;
  highlights?: readonly string[];
  itinerary?: readonly string[];
  meetingPoint?: string;
  pickup?: string;
  inclusions?: readonly string[];
  exclusions?: readonly string[];
  eligibility?: string;
  cancellation?: string;
  activityRequirements?: readonly string[];
  groupType?: "private" | "shared";
  primaryPhoto?: CardMedia;
  cardPhoto?: CardMedia;
  additionalPhoto?: CardMedia;
  primaryCredit?: string;
}

export interface ExperiencePackage {
  id: string;
  name: string;
  currency: "NPR";
  basis: "per-person";
  amountMinor: number;
  maxGuests: number;
  groupType?: ExperienceDetailFixture["groupType"];
}
