import { categories } from "@/config/categories";
import { getDestination } from "@/config/destinations";
import { mobilityFixtures } from "@/data/fixtures/mobility/catalogue";
import type { TransportPlace, TransportRoute, TransportService } from "@/features/catalogue/transport/types";

const identities = {
  "airport-sedan": { id: "demo-transport-001", slug: "kathmandu-airport-sedan" },
  "airport-van": { id: "demo-transport-002", slug: "kathmandu-airport-van" },
  "valley-ride": { id: "demo-transport-003", slug: "kathmandu-bhaktapur-sedan" },
  "pokhara-ride": { id: "demo-transport-004", slug: "kathmandu-pokhara-private-van" },
};

const category = categories.find((entry) => entry.id === "transport")!;
export const transportContent = mobilityFixtures.transport;

export const transportPlaces: TransportPlace[] = transportContent.places.map((place) => {
  const airport = place.id === "ktm-airport";
  const destination = getDestination(airport ? "kathmandu" : place.id);
  if (!destination) throw new Error(`Unknown transport place: ${place.id}`);
  return { ...place, kind: airport ? "airport" : "city", destinationId: destination.id };
});

function transportRoute(origin: TransportPlace, destination: TransportPlace): TransportRoute {
  return { id: `${origin.id}:${destination.id}`, origin, destination };
}

export const transportServices = transportContent.listings.map((source) => {
  const identity = identities[source.id as keyof typeof identities];
  const origin = transportPlaces.find(({ id }) => id === source.origin);
  const destination = transportPlaces.find(({ id }) => id === source.destination);
  const classification = transportContent.filters.find(({ id }) => id === "route")?.options.find(({ id }) => source.filters.includes(id));
  const vehicle = transportContent.filters.find(({ id }) => id === "vehicle")?.options.find(({ id }) => source.filters.includes(id));
  if (!identity || !origin || !destination || !classification || !vehicle || source.bags === undefined) {
    throw new Error(`Incomplete transport fixture: ${source.id}`);
  }

  return {
    ...identity,
    family: "transport" as const,
    mode: "private-transfer",
    title: source.title,
    description: `Private one-way transfer between ${origin.label} and ${destination.label}.`,
    category,
    source,
    classification,
    routes: [
      transportRoute(origin, destination),
      ...(source.reversible ? [transportRoute(destination, origin)] : []),
    ],
    options: [{
      id: vehicle.id, name: vehicle.label, maxPassengers: source.seats, maxBags: source.bags,
      fare: { basis: "per-vehicle", currency: "NPR", amountMinor: source.amountMinor },
      pickupTerms: source.terms,
    }],
    media: vehicle.id === "sedan" ? undefined : source.media,
  } satisfies TransportService & { family: "transport"; category: typeof category; source: typeof source };
});

export const transportRoutes = Array.from(
  new Map(transportServices.flatMap(({ routes }) => routes.map((route) => [route.id, route] as const))).values(),
);

export type TransportProduct = (typeof transportServices)[number];
