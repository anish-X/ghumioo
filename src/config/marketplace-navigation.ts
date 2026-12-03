import { categories } from "./categories";
import { destinationHref, destinations, type DestinationId } from "./destinations";
import type { Category } from "./categories";

export const marketplaceLinks = {
  signIn: { href: "/login", label: "Sign in", description: "Customer sign-in will be available when accounts launch." },
  register: { href: "/register", label: "Create an account", description: "Registration will be available when customer accounts launch." },
  wishlist: { href: "/account/saved", label: "Wishlist", description: "You’ll be able to save and revisit listings once customer accounts are available." },
  bookings: { href: "/trips", label: "My bookings", description: "Your bookings will appear here once reservations are available." },
  quotations: { href: "/custom-trips", label: "Request a custom trip", description: "Travel quotation requests will open once traveller and supplier workflows are ready." },
  partners: { href: "/partners", label: "Partner with us", description: "Supplier applications will open once partner onboarding is available." },
} as const;

export const plannedMarketplacePaths = Object.values(marketplaceLinks).map(({ href }) => href);

export function getPlannedMarketplacePage(path: string) {
  const entry = Object.values(marketplaceLinks).find(({ href }) => href === path);
  if (entry) return { title: entry.label, description: entry.description };

}

export const marketplaceQueryLimit = 100;
const suggestionTerms: Partial<Record<(typeof categories)[number]["id"], string>> = {
  "hotels-stays": "hotel room accommodation lodging",
  "tours-experiences": "sightseeing guided tour experiences",
  "transport": "airport transfer taxi driver",
  "self-drive-cars": "car hire rental",
  "bike-scooter-rentals": "motorbike hire rental bike scooter",
  "spa-wellness": "massage wellbeing spa wellness",
  "adventure": "trekking rafting outdoors",
  "wildlife": "safari nature",
};

export function normalizeMarketplaceQuery(query: string) {
  return query.slice(0, marketplaceQueryLimit).trim().replace(/\s+/g, " ");
}

export function findMarketplaceCategories(query: string) {
  const normalized = normalizeMarketplaceQuery(query);
  const terms = normalized.toLowerCase().split(/[^\p{L}\p{N}]+/u).filter(Boolean);
  if (normalized && !terms.length) return [];

  return categories.filter((category) => {
    const label = `${category.name} ${suggestionTerms[category.id] ?? ""}`.toLowerCase();
    return terms.every((term) => label.includes(term));
  });
}

export type MarketplaceSearchResult =
  | { kind: "category"; id: Category["id"]; name: string; route: Category["route"] }
  | { kind: "destination"; id: DestinationId; name: string; route: ReturnType<typeof destinationHref> };

export function findMarketplaceResults(query: string): MarketplaceSearchResult[] {
  const normalized = normalizeMarketplaceQuery(query);
  const terms = normalized.toLowerCase().split(/[^\p{L}\p{N}]+/u).filter(Boolean);
  const places = terms.length ? destinations.filter(({ label }) => {
    const name = label.toLowerCase();
    return terms.every((term) => name.includes(term));
  }) : [];

  return [
    ...places.map(({ id, label }) => ({ kind: "destination" as const, id, name: label, route: destinationHref(id) })),
    ...findMarketplaceCategories(normalized).map(({ id, name, route }) => ({ kind: "category" as const, id, name, route })),
  ];
}
