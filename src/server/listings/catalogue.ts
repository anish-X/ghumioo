import { leisureListings } from "./leisure";
import { charterServices } from "./charters";
import { rentalListings } from "./rentals";
import type { DestinationId } from "@/config/destinations";
import { categories, type CategoryId } from "@/config/categories";
import { experienceFixtures, experiencePhotoCredits } from "@/data/fixtures/experiences/catalogue";
import { outdoorDetailFixtures } from "@/data/fixtures/listings/outdoor-experiences";
import { potteryPhotoCredit, tourDetailFixtures } from "@/data/fixtures/listings/tours";
import type { ExperiencePackage } from "@/features/catalogue/experiences/types";
import type { ListingIdentity } from "@/features/listings/identity";
import { stayProperties } from "./stays";
import { ticketListings } from "./tickets";
import { transportServices } from "./transport";

const tourCredits: Partial<Record<DestinationId, string>> = {
  bhaktapur: "Bhaktapur Durbar Square", kathmandu: "Boudhanath", pokhara: "Phewa Lake", bandipur: "Bandipur main street",
};

export const experienceListings = categories.flatMap((category) => {
  if (category.template !== "experience") return [];
  const content = experienceFixtures[category.id];
  const fixtures = category.id === "tours-experiences" ? tourDetailFixtures : outdoorDetailFixtures;

  return content.listings.map((source) => {
    const detail = fixtures[source.id];
    const destination = content.destinations.find(({ id }) => id === source.destination);
    const kind = content.activities.find(({ id }) => id === source.activity)?.label;
    if (!detail || !destination || !kind) throw new Error(`Invalid experience fixture: ${category.id}/${source.id}`);

    const primaryCredit = experiencePhotoCredits.find(({ title }) =>
      title === (detail.primaryCredit ?? tourCredits[destination.id]),
    );
    const sample: ExperiencePackage = {
      id: "sample-itinerary", name: detail.packageName, amountMinor: source.amountMinor,
      maxGuests: source.maxGuests, currency: "NPR", basis: "per-person", groupType: detail.groupType,
    };
    const cover = detail.primaryPhoto ?? source.media;
    return {
      ...detail,
      family: "experience" as const,
      source,
      category,
      destination,
      gallery: detail.additionalPhoto ? [cover, detail.additionalPhoto] : [cover],
      credits: [...(primaryCredit ? [primaryCredit] : []), ...(detail.additionalPhoto ? [potteryPhotoCredit] : [])],
      attributes: content.filters.flatMap(({ label, options }) => {
        const values = options.filter(({ id }) => source.filters.includes(id)).map((option) => option.label);
        return values.length ? [{ label, value: values.join(", ") }] : [];
      }),
      kind,
      package: sample,
    };
  });
});

export type ExperienceProduct = (typeof experienceListings)[number];
export const tourListings = experienceListings.filter(({ category }) => category.id === "tours-experiences");
export const canonicalListings = [...experienceListings, ...ticketListings, ...stayProperties, ...transportServices, ...rentalListings, ...charterServices, ...leisureListings];

export function listingHref({ id, slug }: ListingIdentity) {
  return `/listings/${id}/${slug}` as const;
}

export function findListingBySource(category: CategoryId, key: string) {
  return canonicalListings.find((listing) => listing.category.id === category && listing.source.id === key);
}

export function findListingById(id: string) {
  return canonicalListings.find((listing) => listing.id === id);
}

export function relatedExperiences(listing: ExperienceProduct) {
  const candidates = experienceListings.filter(({ id, category, destination }) =>
    id !== listing.id && (category.id === listing.category.id || destination.id === listing.destination.id),
  );
  const rank = (candidate: ExperienceProduct) =>
    Number(candidate.category.id === listing.category.id) * 2 + Number(candidate.destination.id === listing.destination.id);
  return candidates.sort((a, b) => rank(b) - rank(a)).slice(0, 3);
}
