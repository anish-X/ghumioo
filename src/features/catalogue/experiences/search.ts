import type { FilterGroup } from "@/components/search/filters";
import { normalizeMarketplaceQuery } from "@/config/marketplace-navigation";
import { isExperienceTravelDate } from "./packages";
import type { ExperienceCategoryContent, ExperienceListing } from "./types";

export const maxExperienceGuests = 16;

export const experienceSortOptions = [
  { id: "recommended", label: "Catalogue order" },
  { id: "price-asc", label: "Lowest per-guest price" },
  { id: "duration-asc", label: "Shortest duration" },
] as const;

type ExperienceSort = (typeof experienceSortOptions)[number]["id"];
export type ExperienceSearchParams = Record<string, string | string[] | undefined>;

export interface ExperienceCriteria {
  q: string;
  destination: string;
  date: string;
  adults: number;
  children: number;
  filters: string[];
  sort: ExperienceSort;
}

export const defaultExperienceCriteria: ExperienceCriteria = {
  q: "", destination: "", date: "", adults: 1, children: 0, filters: [], sort: "recommended",
};

const durationOptions = [
  { id: "under-four-hours", label: "Under 4 hours", matches: (minutes: number) => minutes < 240 },
  { id: "half-to-full-day", label: "4 hours to 1 day", matches: (minutes: number) => minutes >= 240 && minutes <= 1440 },
  { id: "multi-day", label: "Multi-day", matches: (minutes: number) => minutes > 1440 },
];

export function experienceFilterGroups(content: ExperienceCategoryContent): readonly FilterGroup[] {
  const groups = [
    { id: "activity", label: "Activity", options: content.activities.filter(({ id }) => content.listings.some((listing) => listing.activity === id)) },
    ...content.filters,
  ];
  if (content.filters.some(({ id }) => id === "duration")) return groups;
  const options = durationOptions.filter(({ matches }) => content.listings.some(({ durationMinutes }) => matches(durationMinutes)))
    .map(({ id, label }) => ({ id, label }));
  return [...groups, { id: "duration", label: "Duration", options }];
}

function guestCount(value: string | undefined, min: number, max: number) {
  const count = value && /^\d{1,2}$/.test(value) ? Number(value) : min;
  return Math.max(min, Math.min(count, max));
}

export function parseExperienceSearch(raw: ExperienceSearchParams, content: ExperienceCategoryContent) {
  const single = (key: string) => {
    const value = raw[key];
    return typeof value === "string" ? value : undefined;
  };
  const destination = single("destination") ?? "";
  const date = single("date") ?? "";
  const invalidDate = Boolean(date && !isExperienceTravelDate(date));
  const unsupportedDestination = Boolean(destination && !content.destinations.some(({ id }) => id === destination));
  const adults = guestCount(single("adults"), 1, maxExperienceGuests);
  const children = guestCount(single("children"), 0, maxExperienceGuests - adults);

  const rawFilters = Array.isArray(raw.filter) ? raw.filter : [raw.filter];
  const allowedOptions = experienceFilterGroups(content).flatMap(({ options }) => options.map(({ id }) => id));
  const criteria: ExperienceCriteria = {
    q: normalizeMarketplaceQuery(single("q") ?? ""),
    destination: unsupportedDestination ? "" : destination,
    date: invalidDate ? "" : date,
    adults, children,
    filters: allowedOptions.filter((id) => rawFilters.includes(id)),
    sort: experienceSortOptions.find(({ id }) => id === single("sort"))?.id ?? "recommended",
  };

  return { criteria, invalidDate, unsupportedDestination, example: single("example") };
}

export function experienceSearchHref(path: string, criteria: Partial<ExperienceCriteria> = {}, example?: string) {
  const query = new URLSearchParams();
  if (criteria.q) query.set("q", criteria.q);
  if (criteria.destination) query.set("destination", criteria.destination);
  if (criteria.date) query.set("date", criteria.date);
  if (criteria.adults && criteria.adults !== 1) query.set("adults", String(criteria.adults));
  if (criteria.children) query.set("children", String(criteria.children));
  for (const filter of criteria.filters ?? []) query.append("filter", filter);
  if (criteria.sort && criteria.sort !== "recommended") query.set("sort", criteria.sort);
  if (example) query.set("example", example);
  const search = query.toString();
  return `${path}${search ? `?${search}` : ""}${example ? "#example" : ""}`;
}

export function findExperienceListings(content: ExperienceCategoryContent, criteria: ExperienceCriteria): ExperienceListing[] {
  const words = criteria.q.toLowerCase().split(/[^\p{L}\p{N}]+/u).filter(Boolean);
  const groups = experienceFilterGroups(content);
  const selectedGroups = groups
    .map(({ options }) => options.filter(({ id }) => criteria.filters.includes(id)))
    .filter((options) => options.length);
  const groupSize = criteria.adults + criteria.children;

  const listings = content.listings.filter((listing) => {
    if (criteria.destination && criteria.destination !== listing.destination) return false;
    if (groupSize > listing.maxGuests) return false;

    const duration = durationOptions.find(({ matches }) => matches(listing.durationMinutes));
    const options = [listing.activity, ...listing.filters, duration?.id];
    if (!selectedGroups.every((group) => group.some(({ id }) => options.includes(id)))) return false;

    const destination = content.destinations.find(({ id }) => id === listing.destination);
    const labels = groups.flatMap(({ options: groupOptions }) =>
      groupOptions.filter(({ id }) => options.includes(id)).map(({ label }) => label),
    );
    const text = [listing.title, listing.description, destination?.label, destination?.region, ...labels].join(" ").toLowerCase();
    return words.every((word) => text.includes(word));
  });

  if (criteria.sort === "price-asc") return listings.sort((a, b) => a.amountMinor - b.amountMinor);
  if (criteria.sort === "duration-asc") return listings.sort((a, b) => a.durationMinutes - b.durationMinutes);
  return listings;
}
