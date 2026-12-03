import type { DestinationId } from "@/config/destinations";
import { categories, type CategoryId } from "@/config/categories";
import { experienceFixtures, experiencePhotoCredits } from "@/data/fixtures/experiences/catalogue";
import { potteryPhotoCredit, tourDetailFixtures } from "@/data/fixtures/listings/tours";

const categoryId = "tours-experiences";
const category = categories.find((entry) => entry.id === categoryId);
if (!category) throw new Error("Tours & Experiences category is missing");
const tours = experienceFixtures[categoryId];
const destinationCredits: Partial<Record<DestinationId, string>> = {
  bhaktapur: "Bhaktapur Durbar Square", kathmandu: "Boudhanath", pokhara: "Phewa Lake", bandipur: "Bandipur main street",
};

export const tourListings = tours.listings.flatMap((source) => {
  const detail = tourDetailFixtures[source.id];
  const destination = tours.destinations.find(({ id }) => id === source.destination);
  if (!detail || !destination) return [];

  const primaryCredit = experiencePhotoCredits.find(({ title }) =>
    title === destinationCredits[destination.id],
  );
  return [{
    ...detail,
    source,
    category,
    destination,
    gallery: detail.additionalPhoto ? [source.media, detail.additionalPhoto] : [source.media],
    credits: [...(primaryCredit ? [primaryCredit] : []), ...(detail.additionalPhoto ? [potteryPhotoCredit] : [])],
    guides: tours.filters.find(({ id }) => id === "language")?.options
      .filter(({ id }) => source.filters.includes(id)).map(({ label }) => label).join(", "),
    kind: tours.activities.find(({ id }) => id === source.activity)?.label,
    package: { id: "sample-itinerary", name: detail.packageName, amountMinor: source.amountMinor, maxGuests: source.maxGuests },
  }];
});

export type TourListing = (typeof tourListings)[number];

export function listingHref({ id, slug }: Pick<TourListing, "id" | "slug">) {
  return `/listings/${id}/${slug}` as const;
}

export function findListingBySource(category: CategoryId, key: string) {
  return category === categoryId ? tourListings.find(({ source }) => source.id === key) : undefined;
}

export function findListingById(id: string) {
  return tourListings.find((listing) => listing.id === id);
}

export function relatedTours(listing: TourListing) {
  const otherTours = tourListings.filter(({ id }) => id !== listing.id);
  const isNearby = (candidate: TourListing) => candidate.destination.id === listing.destination.id;
  return [...otherTours.filter(isNearby), ...otherTours.filter((candidate) => !isNearby(candidate))].slice(0, 3);
}
