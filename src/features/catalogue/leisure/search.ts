import { normalizeMarketplaceQuery } from "@/config/marketplace-navigation";
import type { DayPeriod, LeisureContent, LeisureExample } from "./types";

export const maxLeisureGuests = 8;

export const dayPeriods = [
  { id: "morning", label: "Morning" }, { id: "afternoon", label: "Afternoon" }, { id: "evening", label: "Evening" },
] as const;

export const leisureSortOptions = [
  { id: "recommended", label: "Catalogue order" }, { id: "price-asc", label: "Lowest estimated total" },
] as const;

export interface LeisureCriteria {
  q: string;
  destination: string;
  date: string;
  period: DayPeriod | "";
  adults: number;
  children: number;
  filters: string[];
  sort: (typeof leisureSortOptions)[number]["id"];
}

export type LeisureSearchParams = Record<string, string | string[] | undefined>;

export const defaultLeisureCriteria: LeisureCriteria = {
  q: "", destination: "", date: "", period: "", adults: 1, children: 0, filters: [], sort: "recommended",
};

const localDate = new Intl.DateTimeFormat("en-CA", {
  year: "numeric", month: "2-digit", day: "2-digit", timeZone: "Asia/Kathmandu",
});

export function leisureToday(now = new Date()) {
  return localDate.format(now);
}

export function validLeisureDate(date: string, now = new Date()) {
  if (!date) return true;
  if (!/^\d{4}-\d{2}-\d{2}$/.test(date) || date < leisureToday(now)) return false;
  const parsed = new Date(`${date}T00:00:00Z`);
  return Number.isFinite(parsed.getTime()) && parsed.toISOString().startsWith(date);
}

export function leisureFilterGroups(content: LeisureContent) {
  return [{ id: "format", label: "Format", options: content.formats }, content.facet];
}

export function parseLeisureSearch(raw: LeisureSearchParams, content: LeisureContent, pool: boolean) {
  const single = (key: string) => typeof raw[key] === "string" ? raw[key] : undefined;
  let invalidGuests = false;
  const readCount = (key: string, min: number, max: number) => {
    const value = single(key);
    if (value === undefined) return min;
    const count = /^\d{1,2}$/.test(value) ? Number(value) : NaN;
    if (count >= min && count <= max) return count;
    invalidGuests = true;
    return min;
  };
  const adults = readCount("adults", 1, maxLeisureGuests);
  const children = pool ? readCount("children", 0, maxLeisureGuests - adults) : 0;
  const date = single("date") ?? "";
  const destination = single("destination") ?? "";
  const unknownDestination = Boolean(destination && !content.destinations.some(({ id }) => id === destination));
  const invalidDate = !validLeisureDate(date);
  const requested = Array.isArray(raw.filter) ? raw.filter : [raw.filter];
  const criteria: LeisureCriteria = {
    q: normalizeMarketplaceQuery(single("q") ?? ""),
    destination: unknownDestination ? "" : destination,
    date: invalidDate ? "" : date,
    period: dayPeriods.find(({ id }) => id === single("period"))?.id ?? "",
    adults, children,
    filters: leisureFilterGroups(content).flatMap(({ options }) => options.map(({ id }) => id)).filter((id) => requested.includes(id)),
    sort: single("sort") === "price-asc" ? "price-asc" : "recommended",
  };

  const error = unknownDestination ? "Choose a destination from the preview catalogue."
    : invalidDate ? "Choose today or a future date."
      : invalidGuests ? `Choose between 1 and ${maxLeisureGuests} guests.` : "";
  return { criteria, error, exampleId: single("example") };
}

export function leisureHref(path: string, criteria: Partial<LeisureCriteria> = {}, example?: string) {
  const query = new URLSearchParams();
  for (const key of ["q", "destination", "date", "period", "adults", "children", "sort"] as const) {
    const value = criteria[key];
    if (value !== undefined && value !== defaultLeisureCriteria[key]) query.set(key, String(value));
  }
  for (const filter of criteria.filters ?? []) query.append("filter", filter);
  if (example) query.set("example", example);
  const search = query.toString();
  return `${path}${search ? `?${search}` : ""}${example ? "#service-example" : ""}`;
}

export function exampleTotal(example: LeisureExample, criteria: Pick<LeisureCriteria, "adults" | "children">) {
  const adultTotal = criteria.adults * example.amountMinor;
  return example.kind === "pool" ? adultTotal + criteria.children * (example.childAmountMinor ?? 0) : adultTotal;
}

export function findLeisureExamples(content: LeisureContent, criteria: LeisureCriteria) {
  const { q, destination, period, adults, children, filters, sort } = criteria;
  const words = q.toLowerCase().split(/[^\p{L}\p{N}]+/u).filter(Boolean);
  const selectedGroups = leisureFilterGroups(content).map(({ options }) => options.filter(({ id }) => filters.includes(id)))
    .filter((options) => options.length);
  const matches = content.examples.filter((example) => {
    if (destination && destination !== example.destination) return false;
    if (period && !example.periods.includes(period)) return false;
    if (adults + children > example.maxGuests) return false;
    if (children && example.kind === "pool" && example.childAmountMinor === undefined) return false;

    const facet = example.kind === "pool" ? example.access : example.duration < 60 ? "under-hour" : "hour-plus";
    if (!selectedGroups.every((group) => group.some(({ id }) => id === example.format || id === facet))) return false;

    const place = content.destinations.find(({ id }) => id === example.destination);
    const format = content.formats.find(({ id }) => id === example.format);
    const text = [example.title, example.area, place?.label, place?.region, format?.label].join(" ").toLowerCase();
    return !q || (words.length > 0 && words.every((word) => text.includes(word)));
  });
  return sort === "price-asc" ? matches.sort((a, b) => exampleTotal(a, criteria) - exampleTotal(b, criteria)) : matches;
}
