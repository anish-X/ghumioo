import type { FilterGroup } from "@/components/search/filters";
import { normalizeMarketplaceQuery } from "@/config/marketplace-navigation";
import type { ExperienceCategoryContent, ExperienceListing } from "./types";

export const maxExperienceGuests = 16;

export const experienceSortOptions = [
  { id: "recommended", label: "Recommended" },
  { id: "price-asc", label: "Lowest price" },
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

const nepalDate = new Intl.DateTimeFormat("en-CA", {
  timeZone: "Asia/Kathmandu", year: "numeric", month: "2-digit", day: "2-digit",
});

export function experienceTravelDay() {
  return nepalDate.format(new Date());
}

export function isExperienceTravelDate(date: string, today = experienceTravelDay()) {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(date) || date < today) return false;
  const parsed = new Date(`${date}T00:00:00Z`);
  return Number.isFinite(parsed.getTime()) && parsed.toISOString().startsWith(date);
}

export function experienceFilterGroups(content: ExperienceCategoryContent): readonly FilterGroup[] {
  return [{ id: "activity", label: "Activity", options: content.activities }, ...content.filters];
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

    const options = [listing.activity, ...listing.filters];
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
