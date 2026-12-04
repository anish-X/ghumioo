import { normalizeMarketplaceQuery } from "@/config/marketplace-navigation";
import type { TicketContent } from "./types";

export const ticketQuantities = [1, 2, 3, 4, 5, 6, 7, 8] as const;

export const ticketSortOptions = [
  { id: "recommended", label: "Catalogue order" },
  { id: "price-asc", label: "Lowest ticket price" },
] as const;

export interface TicketCriteria {
  q: string;
  destination: string;
  date: string;
  quantity: number;
  filters: string[];
  sort: (typeof ticketSortOptions)[number]["id"];
}

export type TicketSearchParams = Record<string, string | string[] | undefined>;

export const defaultTicketCriteria: TicketCriteria = {
  q: "", destination: "", date: "", quantity: 1, filters: [], sort: "recommended",
};

const nepalDay = new Intl.DateTimeFormat("en-CA", {
  year: "numeric", month: "2-digit", day: "2-digit", timeZone: "Asia/Kathmandu",
});

export function ticketToday() {
  return nepalDay.format(new Date());
}

export function validTicketDate(date: string) {
  if (!date) return true;
  if (!/^\d{4}-\d{2}-\d{2}$/.test(date) || date < ticketToday()) return false;
  const value = new Date(`${date}T00:00:00Z`);
  return Number.isFinite(value.getTime()) && value.toISOString().startsWith(date);
}

export function ticketFilterGroups(content: TicketContent) {
  return [{ id: "format", label: "Format", options: content.types }, content.facet];
}

export function parseTicketSearch(raw: TicketSearchParams, content: TicketContent) {
  const single = (key: string) => typeof raw[key] === "string" ? raw[key] : undefined;
  const date = single("date") ?? "";
  const destination = single("destination") ?? "";
  const invalidDate = !validTicketDate(date);
  const unknownDestination = Boolean(destination && !content.destinations.some(({ id }) => id === destination));
  const selected = Array.isArray(raw.filter) ? raw.filter : [raw.filter];
  const quantity = single("quantity");
  const criteria: TicketCriteria = {
    q: normalizeMarketplaceQuery(single("q") ?? ""),
    destination: unknownDestination ? "" : destination,
    date: invalidDate ? "" : date,
    quantity: ticketQuantities.find((count) => String(count) === quantity) ?? 1,
    filters: ticketFilterGroups(content).flatMap(({ options }) => options.map(({ id }) => id)).filter((id) => selected.includes(id)),
    sort: ticketSortOptions.find(({ id }) => id === single("sort"))?.id ?? "recommended",
  };
  return { criteria, invalidDate, unknownDestination, example: single("example") };
}

export function ticketSearchHref(path: string, criteria: Partial<TicketCriteria> = {}, example?: string) {
  const params = new URLSearchParams();
  for (const key of ["q", "destination", "date", "quantity", "sort"] as const) {
    const value = criteria[key];
    if (value !== undefined && value !== defaultTicketCriteria[key]) params.set(key, String(value));
  }
  for (const filter of criteria.filters ?? []) params.append("filter", filter);
  if (example) params.set("example", example);
  const query = params.toString();
  return `${path}${query ? `?${query}` : ""}${example ? "#ticket-example" : ""}`;
}

export function findTicketListings(content: TicketContent, criteria: TicketCriteria) {
  const { destination, date, filters, q, sort } = criteria;
  if (content.schedule && date) return [];
  const words = q.toLowerCase().split(/[^\p{L}\p{N}]+/u).filter(Boolean);
  const selectedGroups = ticketFilterGroups(content).map(({ options }) => options.filter(({ id }) => filters.includes(id)))
    .filter((options) => options.length);

  const matches = content.listings.filter((listing) => {
    if (destination && destination !== listing.destination) return false;
    if (!selectedGroups.every((options) => options.some(({ id }) => id === listing.type || id === listing.facet))) return false;

    const place = content.destinations.find(({ id }) => id === listing.destination);
    const type = content.types.find(({ id }) => id === listing.type);
    const facet = content.schedule ? content.facet.options.find(({ id }) => id === listing.facet) : undefined;
    const text = [facet?.label, listing.title, listing.venue, listing.tier, listing.admission, type?.label, place?.label, place?.region].join(" ").toLowerCase();
    return !q || (words.length > 0 && words.every((word) => text.includes(word)));
  });

  return sort === "price-asc" ? matches.sort((a, b) => a.amountMinor - b.amountMinor) : matches;
}
