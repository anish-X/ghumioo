import type { MobilityCategory } from "@/config/categories";
import type { MobilityContent } from "./types";

export type MobilitySearchParams = Record<string, string | string[] | undefined>;

export interface MobilityCriteria {
  origin: string;
  destination: string;
  fromDate: string;
  fromTime: string;
  toDate: string;
  toTime: string;
  passengers: number;
  bags: number;
  age: number;
  licence: "" | "nepal" | "other";
  filters: string[];
  sort: "recommended" | "price-asc";
}

export const defaultMobilityCriteria: MobilityCriteria = {
  origin: "", destination: "", fromDate: "", fromTime: "", toDate: "", toTime: "",
  passengers: 1, bags: 0, age: 0, licence: "", filters: [], sort: "recommended",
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

export function mobilityError(criteria: MobilityCriteria, rental: boolean) {
  const { origin, destination, fromDate, fromTime, toDate, toTime } = criteria;
  if (origin && origin === destination) return rental ? "Choose a different return location or use the pickup location." : "Choose different pickup and drop-off locations.";
  if (!fromDate && !fromTime && !toDate && !toTime) return "";

  if (!validLocalDateTime(fromDate, fromTime)) return "Choose a valid pickup date and time.";
  const now = nepalClock();
  const start = `${fromDate}T${fromTime}`;
  if (start < `${now.date}T${now.time}`) return "Choose a pickup time from now onward in Nepal local time.";
  if (rental && (!validLocalDateTime(toDate, toTime) || `${toDate}T${toTime}` <= start)) {
    return "Choose a return date and time after pickup.";
  }
  return "";
}

export function mobilityLimits(template: MobilityCategory["template"]) {
  return template === "group-transport" ? { passengers: 56, bags: 50 } : { passengers: 12, bags: 12 };
}

const requestKeys = [
  "origin", "destination", "fromDate", "fromTime", "toDate", "toTime",
  "passengers", "bags", "age", "licence", "sort",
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
  const rental = category.template === "rental";
  const licence = rental ? single("licence") : undefined;
  const limits = mobilityLimits(category.template);
  const criteria: MobilityCriteria = {
    origin: placeExists(origin) ? origin : "", destination: placeExists(destination) ? destination : "",
    fromDate: single("fromDate") ?? "", fromTime: single("fromTime") ?? "",
    toDate: rental ? single("toDate") ?? "" : "", toTime: rental ? single("toTime") ?? "" : "",
    passengers: rental ? 1 : integer("passengers", 1, limits.passengers, 1),
    bags: rental ? 0 : integer("bags", 0, limits.bags, 0),
    age: rental ? integer("age", 1, 120, 0) : 0,
    licence: licence === "nepal" || licence === "other" ? licence : "",
    filters: content.filters.flatMap(({ options }) => options.map(({ id }) => id)).filter((id) => rawFilters.includes(id)),
    sort: single("sort") === "price-asc" ? "price-asc" : "recommended",
  };
  const error = unknownLocation ? "Choose a location from the preview catalogue."
    : invalidCount ? "Enter a valid passenger, luggage or age value for this category."
      : mobilityError(criteria, rental);
  return { criteria, error, example: single("example") };
}

export function findMobilityListings(content: MobilityContent, criteria: MobilityCriteria, rental: boolean) {
  const { origin, destination, passengers, bags, age, filters, sort } = criteria;
  const selectedGroups = content.filters.map(({ options }) => options.filter(({ id }) => filters.includes(id))).filter((options) => options.length);
  const fitsRoute = (from: string, to?: string) => (!origin || origin === from) && (!destination || destination === to);
  const results = content.listings.filter((listing) => {
    if (!selectedGroups.every((group) => group.some(({ id }) => listing.filters.includes(id)))) return false;
    if (rental) {
      return (!origin || origin === listing.origin) && (!destination || destination === listing.alternateReturn)
        && (!age || age >= (listing.minimumAge ?? 0));
    }

    return (fitsRoute(listing.origin, listing.destination)
      || Boolean(listing.reversible && listing.destination && fitsRoute(listing.destination, listing.origin)))
      && passengers <= listing.seats && bags <= (listing.bags ?? 0);
  });
  return sort === "price-asc" ? results.sort((a, b) => a.amountMinor - b.amountMinor) : results;
}

export function rentalDays(criteria: MobilityCriteria) {
  const start = new Date(`${criteria.fromDate}T${criteria.fromTime}:00+05:45`).getTime();
  const end = new Date(`${criteria.toDate}T${criteria.toTime}:00+05:45`).getTime();
  return Math.ceil((end - start) / 86400000);
}
