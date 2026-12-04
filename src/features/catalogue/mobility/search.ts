import type { MobilityCategory } from "@/config/categories";
import type { MobilityContent } from "./types";

export type MobilitySearchParams = Record<string, string | string[] | undefined>;

export interface MobilityCriteria {
  origin: string;
  destination: string;
  fromDate: string;
  fromTime: string;
  passengers: number;
  bags: number;
  filters: string[];
  sort: "recommended" | "price-asc";
}

export const defaultMobilityCriteria: MobilityCriteria = {
  origin: "", destination: "", fromDate: "", fromTime: "",
  passengers: 1, bags: 0, filters: [], sort: "recommended",
};

export const mobilitySort = [
  { id: "recommended", label: "Recommended" }, { id: "price-asc", label: "Lowest example price" },
] as const;

const localDateTime = new Intl.DateTimeFormat("en-CA", {
  year: "numeric", month: "2-digit", day: "2-digit", hour: "2-digit", minute: "2-digit",
  hourCycle: "h23", timeZone: "Asia/Kathmandu",
});

function nepalClock() {
  const parts = Object.fromEntries(localDateTime.formatToParts().map(({ type, value }) => [type, value]));
  return { date: `${parts.year}-${parts.month}-${parts.day}`, time: `${parts.hour}:${parts.minute}` };
}

export function mobilityToday() {
  return nepalClock().date;
}

function validLocalDateTime(date: string, time: string) {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(date) || !/^(?:[01]\d|2[0-3]):[0-5]\d$/.test(time)) return false;
  const value = new Date(`${date}T00:00:00Z`);
  return Number.isFinite(value.getTime()) && value.toISOString().startsWith(date);
}

export function mobilityError(criteria: MobilityCriteria) {
  const { origin, destination, fromDate, fromTime } = criteria;
  if (origin && origin === destination) return "Choose different pickup and drop-off locations.";
  if (!fromDate && !fromTime) return "";

  if (!validLocalDateTime(fromDate, fromTime)) return "Choose a valid pickup date and time.";
  const now = nepalClock();
  const start = `${fromDate}T${fromTime}`;
  if (start < `${now.date}T${now.time}`) return "Choose a pickup time from now onward in Nepal local time.";
  return "";
}

export function mobilityLimits(template: MobilityCategory["template"]) {
  return template === "group-transport" ? { passengers: 56, bags: 50 } : { passengers: 12, bags: 12 };
}

const requestKeys = [
  "origin", "destination", "fromDate", "fromTime",
  "passengers", "bags", "sort",
] as const;

export function mobilityHref(path: string, criteria: Partial<MobilityCriteria> = {}, example?: string) {
  const query = new URLSearchParams();
  for (const key of requestKeys) {
    const value = criteria[key];
    if (value !== undefined && value !== defaultMobilityCriteria[key]) query.set(key, String(value));
  }
  for (const filter of criteria.filters ?? []) query.append("filter", filter);
  if (example) query.set("example", example);
  const search = query.toString();
  return `${path}${search ? `?${search}` : ""}${example ? "#vehicle-example" : ""}`;
}

export function parseMobilitySearch(raw: MobilitySearchParams, category: MobilityCategory, content: MobilityContent) {
  const single = (key: string) => typeof raw[key] === "string" ? raw[key] : undefined;
  let invalidCount = false;
  const integer = (key: string, min: number, max: number, fallback: number) => {
    const value = single(key);
    if (!value) return fallback;
    const count = /^\d{1,3}$/.test(value) ? Number(value) : NaN;
    if (count >= min && count <= max) return count;
    invalidCount = true;
    return fallback;
  };
  const rawFilters = Array.isArray(raw.filter) ? raw.filter : [raw.filter];
  const origin = single("origin") ?? "";
  const destination = single("destination") ?? "";
  const placeExists = (value: string) => !value || content.places.some(({ id }) => id === value);
  const unknownLocation = !placeExists(origin) || !placeExists(destination);
  const limits = mobilityLimits(category.template);
  const criteria: MobilityCriteria = {
    origin: placeExists(origin) ? origin : "", destination: placeExists(destination) ? destination : "",
    fromDate: single("fromDate") ?? "", fromTime: single("fromTime") ?? "",
    passengers: integer("passengers", 1, limits.passengers, 1),
    bags: integer("bags", 0, limits.bags, 0),
    filters: content.filters.flatMap(({ options }) => options.map(({ id }) => id)).filter((id) => rawFilters.includes(id)),
    sort: single("sort") === "price-asc" ? "price-asc" : "recommended",
  };
  const error = unknownLocation ? "Choose a location from the preview catalogue."
    : invalidCount ? "Enter a valid passenger, luggage or age value for this category."
      : mobilityError(criteria);
  return { criteria, error, example: single("example") };
}

export function findMobilityListings(content: MobilityContent, criteria: MobilityCriteria) {
  const { origin, destination, passengers, bags, filters, sort } = criteria;
  const selectedGroups = content.filters.map(({ options }) => options.filter(({ id }) => filters.includes(id))).filter((options) => options.length);
  const fitsRoute = (from: string, to?: string) => (!origin || origin === from) && (!destination || destination === to);
  const results = content.listings.filter((listing) => {
    if (!selectedGroups.every((group) => group.some(({ id }) => listing.filters.includes(id)))) return false;
    return (fitsRoute(listing.origin, listing.destination)
      || Boolean(listing.reversible && listing.destination && fitsRoute(listing.destination, listing.origin)))
      && passengers <= listing.seats && bags <= (listing.bags ?? 0);
  });
  return sort === "price-asc" ? results.sort((a, b) => a.amountMinor - b.amountMinor) : results;
}
