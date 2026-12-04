import { normalizeMarketplaceQuery } from "../../../config/marketplace-navigation";
import type { StayKind, StayPreference } from "./types";

export const stayKindNames = { hotel: "Hotel", heritage: "Heritage stay", guesthouse: "Guesthouse" } as const satisfies Record<StayKind, string>;

export const stayFilterGroups = [
  { id: "property", label: "Property type", options: [
    { id: "hotel", label: "Hotels" }, { id: "heritage", label: "Heritage stays" },
    { id: "guesthouse", label: "Guesthouses" },
  ] },
  { id: "room", label: "Room type", options: [
    { id: "double-room", label: "Double room" }, { id: "twin-room", label: "Twin room" },
    { id: "family-room", label: "Family room" },
  ] },
  { id: "meals", label: "Meal plan", options: [{ id: "breakfast", label: "Breakfast included" }] },
] as const;

export const staySortOptions = [
  { id: "recommended", label: "Catalogue order" }, { id: "nightly-asc", label: "Lowest nightly price" },
  { id: "nightly-desc", label: "Highest nightly price" },
] as const;

export interface StayCriteria extends StayPreference {
  q: string;
  destination: string;
  filters: string[];
  sort: (typeof staySortOptions)[number]["id"];
}

export const maxStayGuests = 16;
export const maxStayRooms = 8;

export const defaultStayCriteria: StayCriteria = {
  q: "", destination: "", fromDate: "", toDate: "", adults: 2, children: 0, rooms: 1,
  filters: [], sort: "recommended",
};

const nepalDate = new Intl.DateTimeFormat("en-CA", {
  timeZone: "Asia/Kathmandu", year: "numeric", month: "2-digit", day: "2-digit",
});
const displayedDate = new Intl.DateTimeFormat("en-GB", {
  timeZone: "UTC", day: "numeric", month: "short", year: "numeric",
});

export function stayToday(now = new Date()) {
  return nepalDate.format(now);
}

export function formatStayDate(date: string) {
  return displayedDate.format(new Date(`${date}T00:00:00Z`));
}

function calendarDay(date: string) {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(date)) return NaN;
  const value = new Date(`${date}T00:00:00Z`);
  // UTC midnight gives each calendar date an ordinal independent of local offsets.
  return Number.isFinite(value.getTime()) && value.toISOString().startsWith(date) ? value.getTime() / 86400000 : NaN;
}

export function stayNights(fromDate: string, toDate: string) {
  return calendarDay(toDate) - calendarDay(fromDate);
}

export function validStayDates(fromDate: string, toDate: string, today = stayToday()) {
  return (!fromDate && !toDate) || (fromDate >= today && stayNights(fromDate, toDate) > 0);
}

export type StaySearchParams = Record<string, string | string[] | undefined>;

export function parseStaySearch(raw: StaySearchParams, destinationIds: readonly string[]) {
  const single = (key: string) => typeof raw[key] === "string" ? raw[key] : undefined;
  const destination = single("destination") ?? "";
  const fromDate = single("fromDate") ?? "";
  const toDate = single("toDate") ?? "";
  const invalidDates = Array.isArray(raw.fromDate) || Array.isArray(raw.toDate) || !validStayDates(fromDate, toDate);
  const unknownDestination = Array.isArray(raw.destination) || Boolean(destination && !destinationIds.includes(destination));
  let invalidCounts = false;

  function count(key: "adults" | "children" | "rooms", min: number, max: number) {
    if (raw[key] === undefined) return defaultStayCriteria[key];
    const value = single(key);
    if (value && /^\d{1,2}$/.test(value) && Number(value) >= min && Number(value) <= max) return Number(value);
    invalidCounts = true;
    return defaultStayCriteria[key];
  }

  const adults = count("adults", 1, maxStayGuests);
  const children = count("children", 0, maxStayGuests);
  const rooms = count("rooms", 1, maxStayRooms);
  const rawFilters = Array.isArray(raw.filter) ? raw.filter : [raw.filter];
  const allowedFilters = stayFilterGroups.flatMap(({ options }) => [...options].map(({ id }) => id));
  const criteria: StayCriteria = {
    q: normalizeMarketplaceQuery(single("q") ?? ""),
    destination: unknownDestination ? "" : destination,
    fromDate: invalidDates ? "" : fromDate,
    toDate: invalidDates ? "" : toDate,
    adults, children, rooms,
    filters: allowedFilters.filter((id) => rawFilters.includes(id)),
    sort: staySortOptions.find(({ id }) => id === single("sort"))?.id ?? "recommended",
  };
  return { criteria, invalidDates, invalidCounts, unknownDestination, example: single("example") };
}

export function staySearchHref(path: string, criteria: Partial<StayCriteria> = {}, example?: string) {
  const query = new URLSearchParams();
  for (const key of ["q", "destination", "fromDate", "toDate", "adults", "children", "rooms", "sort"] as const) {
    const value = criteria[key];
    if (value !== undefined && value !== defaultStayCriteria[key]) query.set(key, String(value));
  }
  for (const filter of criteria.filters ?? []) query.append("filter", filter);
  if (example) query.set("example", example);
  const search = query.toString();
  return `${path}${search ? `?${search}` : ""}${example ? "#stay-example" : ""}`;
}
