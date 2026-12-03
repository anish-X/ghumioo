import { normalizeMarketplaceQuery } from "@/config/marketplace-navigation";

export const stayFilterGroups = [
  { id: "property", label: "Property type", options: [
    { id: "hotel", label: "Hotels" }, { id: "heritage", label: "Heritage stays" },
    { id: "guesthouse", label: "Guesthouses" },
  ] },
  { id: "meals", label: "Meal plan", options: [{ id: "breakfast", label: "Breakfast included" }] },
] as const;

export const staySortOptions = [
  { id: "recommended", label: "Recommended" }, { id: "nightly-asc", label: "Lowest nightly price" },
] as const;

export interface StayCriteria {
  q: string;
  destination: string;
  fromDate: string;
  toDate: string;
  adults: number;
  children: number;
  rooms: number;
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

export function stayToday() {
  return nepalDate.format(new Date());
}

function dayNumber(date: string) {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(date)) return NaN;
  const value = new Date(`${date}T00:00:00Z`);
  return Number.isFinite(value.getTime()) && value.toISOString().startsWith(date) ? value.getTime() / 86400000 : NaN;
}

export function stayNights(fromDate: string, toDate: string) {
  return dayNumber(toDate) - dayNumber(fromDate);
}

export function validStayDates(fromDate: string, toDate: string) {
  return (!fromDate && !toDate) || (fromDate >= stayToday() && stayNights(fromDate, toDate) > 0);
}

function boundedCount(value: string | undefined, fallback: number, min: number, max: number) {
  const count = value && /^\d{1,2}$/.test(value) ? Number(value) : fallback;
  return Math.min(max, Math.max(min, count));
}

export type StaySearchParams = Record<string, string | string[] | undefined>;

export function parseStaySearch(raw: StaySearchParams, destinationIds: readonly string[]) {
  const single = (key: string) => typeof raw[key] === "string" ? raw[key] : undefined;
  const destination = single("destination") ?? "";
  const fromDate = single("fromDate") ?? "";
  const toDate = single("toDate") ?? "";
  const invalidDates = !validStayDates(fromDate, toDate);
  const unknownDestination = Boolean(destination && !destinationIds.includes(destination));
  const adults = boundedCount(single("adults"), 2, 1, maxStayGuests);
  const children = boundedCount(single("children"), 0, 0, maxStayGuests - adults);
  const rooms = boundedCount(single("rooms"), 1, 1, maxStayRooms);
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
  return { criteria, invalidDates, unknownDestination, example: single("example") };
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
