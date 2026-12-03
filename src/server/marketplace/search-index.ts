import { categories } from "@/config/categories";
import type { MarketplaceSearchListing } from "@/config/marketplace-navigation";
import { experienceFixtures } from "@/data/fixtures/experiences/catalogue";
import { stayListings } from "@/data/fixtures/stays/catalogue";
import { experienceSearchHref } from "@/features/catalogue/experiences/search";
import { staySearchHref } from "@/features/catalogue/stays/search";
import { tourListings, listingHref } from "@/server/listings/catalogue";

const experiencePreviews = (["adventure", "wildlife"] as const).flatMap((categoryId) => {
  const content = experienceFixtures[categoryId];
  const category = categories.find(({ id }) => id === categoryId)!;
  return content.listings.map((listing) => ({
    kind: "experience-preview" as const,
    id: `${categoryId}-${listing.id}`,
    name: listing.title,
    route: experienceSearchHref(category.searchRoute, { destination: listing.destination }, listing.id),
    keywords: [
      category.name,
      content.destinations.find(({ id }) => id === listing.destination)?.label,
      content.activities.find(({ id }) => id === listing.activity)?.label,
    ].join(" "),
  }));
});

const staysCategory = categories.find(({ id }) => id === "hotels-stays")!;

export const marketplaceSearchListings: readonly MarketplaceSearchListing[] = [
  ...tourListings.map((listing) => ({
    kind: "experience" as const,
    id: listing.id,
    name: listing.source.title,
    route: listingHref(listing),
    keywords: [listing.destination.label, listing.kind, "tour experience"].join(" "),
  })),
  ...stayListings.map((stay) => ({
    kind: "stay-preview" as const,
    id: stay.id,
    name: stay.title,
    route: staySearchHref(staysCategory.searchRoute, { destination: stay.destination }, stay.id),
    keywords: [stay.location, stay.area, stay.kind, stay.roomType, "accommodation"].join(" "),
  })),
  ...experiencePreviews,
];
