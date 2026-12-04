import { categories } from "@/config/categories";
import { getDestination } from "@/config/destinations";
import { mobilityFixtures } from "@/data/fixtures/mobility/catalogue";
import { rentalPhotos } from "@/data/fixtures/rentals/photos";
import type { RentalCategory, RentalOffer } from "@/features/catalogue/rentals/types";

const identities = {
  "kathmandu-compact": { id: "demo-car-001", slug: "kathmandu-compact-automatic" },
  "kathmandu-suv": { id: "demo-car-002", slug: "kathmandu-manual-suv" },
  "pokhara-compact": { id: "demo-car-003", slug: "pokhara-compact-manual" },
  "bhaktapur-suv": { id: "demo-car-004", slug: "bhaktapur-automatic-suv" },
  "pokhara-scooter": { id: "demo-bike-001", slug: "pokhara-automatic-scooter" },
  "kathmandu-bike": { id: "demo-bike-002", slug: "kathmandu-manual-motorcycle" },
  "kathmandu-scooter": { id: "demo-bike-003", slug: "kathmandu-city-scooter" },
  "bhaktapur-bike": { id: "demo-bike-004", slug: "bhaktapur-manual-motorcycle" },
};

export const rentalListings = categories.filter((category) => category.template === "rental").flatMap((category) => {
  const content = mobilityFixtures[category.id];
  return content.listings.map((source) => {
    const identity = identities[source.id as keyof typeof identities];
    const city = getDestination(source.origin);
    const alternate = source.alternateReturn ? getDestination(source.alternateReturn) : undefined;
    const vehicleClass = content.filters.find(({ id }) => id === "class")?.options.find(({ id }) => source.filters.includes(id));
    if (!identity || !city || !vehicleClass || !source.transmission || (source.alternateReturn && !alternate)) {
      throw new Error(`Incomplete rental fixture: ${source.id}`);
    }

    return {
      ...identity,
      family: "rental" as const,
      category,
      source,
      title: source.title,
      destination: city,
      description: `${vehicleClass.label} class with ${source.transmission.toLowerCase()} transmission and pickup in ${city.label}.`,
      pickup: city,
      returns: alternate ? [city, alternate] : [city],
      photos: [vehicleClass.id === "scooter" ? rentalPhotos.scooterExterior : source.media,
        ...(vehicleClass.id === "suv" && source.transmission === "Automatic" ? [rentalPhotos.suvInterior] : [])],
      option: {
        id: source.id,
        vehicleClass,
        representation: "vehicle-class",
        specifications: { seats: source.seats, bags: source.bags, transmission: source.transmission },
        terms: {
          rate: { unit: "day", rounding: "started-24-hours", currency: "NPR", amountMinor: source.amountMinor },
          minimumAge: source.minimumAge,
          operatorQuestions: source.terms,
        },
      },
    } satisfies RentalOffer & { family: "rental"; source: typeof source };
  });
});

export type RentalProduct = (typeof rentalListings)[number];

export function rentalsForCategory(category: RentalCategory["id"]) {
  return rentalListings.filter((listing) => listing.category.id === category);
}
