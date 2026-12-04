import { categories } from "@/config/categories";
import { getDestination } from "@/config/destinations";
import { mobilityFixtures } from "@/data/fixtures/mobility/catalogue";
import coach from "@/data/fixtures/mobility/coach.webp";
import type { CharterRoute, CharterService } from "@/features/catalogue/charters/types";
import type { TransportPlace } from "@/features/catalogue/transport/types";

const identities = {
  "pokhara-coach": { id: "demo-charter-001", slug: "kathmandu-pokhara-coach" },
  "pokhara-minibus": { id: "demo-charter-002", slug: "kathmandu-pokhara-minibus" },
  "chitwan-coach": { id: "demo-charter-003", slug: "kathmandu-chitwan-coach" },
  "valley-minibus": { id: "demo-charter-004", slug: "kathmandu-valley-minibus" },
};

export const charterCategory = categories.find(({ id }) => id === "bus-rentals")!;
export const charterContent = mobilityFixtures["bus-rentals"];
const classGroup = charterContent.filters.find(({ id }) => id === "class");
if (!classGroup) throw new Error("Missing charter vehicle classes");
export const charterClassGroup = classGroup;
export const charterCoachPhoto = { src: coach, alt: "Illustrative full-size tourist coach at a roadside stop in Nepal" };
export const charterCoachCredit = {
  title: "Tourist coach at a roadside stop in Nepal", author: "Stephen Mason (calflier001)",
  url: "https://commons.wikimedia.org/wiki/File:POKHARA_BOUND_BUS_FROM_KATHMANDU(8_HOURS)_AT_A_REST_STOP_IN_NEPAL_FEB_2013_(8570560429).jpg",
  license: "CC BY-SA 2.0", licenseUrl: "https://creativecommons.org/licenses/by-sa/2.0/",
};

export const charterPlaces: TransportPlace[] = charterContent.places.map((place) => {
  const destination = getDestination(place.id);
  if (!destination) throw new Error(`Unknown charter stop: ${place.id}`);
  return { ...place, kind: "city", destinationId: destination.id };
});

function directedRoute(origin: TransportPlace, destination: TransportPlace): CharterRoute {
  return { id: `${origin.id}:${destination.id}`, origin, destination, arrangement: "one-way" };
}

export const charterServices = charterContent.listings.map((source) => {
  const identity = identities[source.id as keyof typeof identities];
  const origin = charterPlaces.find(({ id }) => id === source.origin);
  const destination = charterPlaces.find(({ id }) => id === source.destination);
  const vehicleClass = charterClassGroup.options.find(({ id }) => source.filters.includes(id));
  if (!identity || !origin || !destination || (vehicleClass?.id !== "coach" && vehicleClass?.id !== "minibus")) {
    throw new Error(`Incomplete charter fixture: ${source.id}`);
  }

  return {
    ...identity,
    family: "charter" as const,
    classification: "group-charter",
    category: charterCategory,
    source,
    title: source.title,
    description: `One-way private group charter between ${origin.label} and ${destination.label}.`,
    routes: [directedRoute(origin, destination), ...(source.reversible ? [directedRoute(destination, origin)] : [])],
    vehicle: { id: vehicleClass.id, label: vehicleClass.label, seats: source.seats, bags: source.bags },
    terms: {
      fare: { currency: "NPR", basis: "per-trip", amountMinor: source.amountMinor },
      driverIncluded: source.id === "pokhara-coach" || source.id === "pokhara-minibus" ? true : undefined,
      summary: source.terms,
    },
    media: vehicleClass.id === "coach" ? charterCoachPhoto : { ...source.media, alt: "Illustrative minibus exterior" },
  } satisfies CharterService & { family: "charter"; source: typeof source; category: typeof charterCategory };
});

export const charterRoutes = Array.from(
  new Map(charterServices.flatMap(({ routes }) => routes.map((route) => [route.id, route] as const))).values(),
);
export type CharterProduct = (typeof charterServices)[number];
