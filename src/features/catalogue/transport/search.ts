import type { FilterGroup } from "@/components/search/filters";
import type { TransportOption, TransportPreference, TransportRoute, TransportSelection, TransportService } from "./types";

export const transportSearchPath = "/categories/transport/search";
export const transportLimits = { passengers: 12, bags: 12 };
export const transportExampleNotice = "Example fare and planning preferences. Availability and pickup arrangements require operator confirmation.";
export const transportPriceUnit = "vehicle / one-way trip";

export const transportSortOptions = [
  { id: "recommended", label: "Catalogue order" },
  { id: "price-asc", label: "Lowest example fare" },
  { id: "price-desc", label: "Highest example fare" },
] as const;

export interface TransportCriteria extends TransportPreference {
  filters: string[];
  sort: (typeof transportSortOptions)[number]["id"];
}

export type TransportSearchParams = Record<string, string | string[] | undefined>;

export const defaultTransportPreference: TransportPreference = {
  origin: "", destination: "", fromDate: "", fromTime: "", passengers: 1, bags: 0,
};
export const defaultTransportCriteria: TransportCriteria = { ...defaultTransportPreference, filters: [], sort: "recommended" };

const nepalDateTime = new Intl.DateTimeFormat("en-CA", {
  year: "numeric", month: "2-digit", day: "2-digit", hour: "2-digit", minute: "2-digit",
  hourCycle: "h23", timeZone: "Asia/Kathmandu",
});
const dateLabel = new Intl.DateTimeFormat("en-GB", { dateStyle: "medium", timeZone: "UTC" });

export function transportClock(now = new Date()) {
  const parts = Object.fromEntries(nepalDateTime.formatToParts(now).map(({ type, value }) => [type, value]));
  return { date: `${parts.year}-${parts.month}-${parts.day}`, time: `${parts.hour}:${parts.minute}` };
}

export function isTransportDate(date: string) {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(date)) return false;
  const value = new Date(`${date}T00:00:00Z`);
  return Number.isFinite(value.getTime()) && value.toISOString().slice(0, 10) === date;
}

export function formatTransportDate(date: string) {
  return dateLabel.format(new Date(`${date}T00:00:00Z`));
}

export function transportDateError({ fromDate, fromTime }: TransportPreference, clock = transportClock()) {
  if (fromDate && !isTransportDate(fromDate)) return "Choose a valid departure date.";
  if (fromDate && fromDate < clock.date) return "Choose today or a later date in Nepal.";
  if (!fromTime) return "";
  if (!fromDate) return "Choose a departure date for your preferred pickup time.";
  if (!/^(?:[01]\d|2[0-3]):[0-5]\d$/.test(fromTime)) return "Enter a valid pickup time.";
  if (fromDate === clock.date && fromTime < clock.time) return "Choose a pickup time from now onward in Nepal.";
  return "";
}

export function matchesTransportRoute(route: TransportRoute, { origin, destination }: Pick<TransportPreference, "origin" | "destination">) {
  return (!origin || route.origin.id === origin) && (!destination || route.destination.id === destination);
}

export function transportRouteError(routes: readonly TransportRoute[], preference: TransportPreference, complete = false) {
  const { origin, destination } = preference;
  if (complete && (!origin || !destination)) return "Choose both a pickup and a drop-off location.";
  if (origin && origin === destination) return "Choose different pickup and drop-off locations.";
  if (!routes.some((route) => matchesTransportRoute(route, preference))) return "No example service covers this pickup and drop-off direction.";
  return "";
}

function partyError({ passengers, bags }: TransportPreference) {
  if (!Number.isInteger(passengers) || passengers < 1 || passengers > transportLimits.passengers) return "Enter a valid passenger count.";
  if (!Number.isInteger(bags) || bags < 0 || bags > transportLimits.bags) return "Enter a valid luggage count.";
  return "";
}

export function fitsTransportOption(option: TransportOption, preference: TransportPreference) {
  return preference.passengers <= option.maxPassengers && preference.bags <= option.maxBags;
}

const preferenceKeys = ["origin", "destination", "fromDate", "fromTime", "passengers", "bags"] as const;

export function transportHref(path: string, preference: Partial<TransportCriteria> = {}, optionId?: string) {
  const params = new URLSearchParams();
  for (const key of preferenceKeys) {
    const value = preference[key];
    if (value !== undefined && value !== defaultTransportPreference[key]) params.set(key, String(value));
  }
  for (const filter of preference.filters ?? []) params.append("filter", filter);
  if (preference.sort && preference.sort !== "recommended") params.set("sort", preference.sort);
  if (optionId) params.set("option", optionId);
  return params.size ? `${path}?${params}` : path;
}

function readTransportPreference(raw: TransportSearchParams, routes: readonly TransportRoute[], clock: ReturnType<typeof transportClock>) {
  const single = (key: string) => typeof raw[key] === "string" ? raw[key] : "";
  const hasPlace = (id: string) => !id || routes.some((route) => route.origin.id === id || route.destination.id === id);
  const origin = single("origin");
  const destination = single("destination");
  const count = (key: "passengers" | "bags") => {
    if (raw[key] === undefined) return defaultTransportPreference[key];
    const value = single(key);
    return /^\d{1,2}$/.test(value) ? Number(value) : NaN;
  };
  const preference: TransportPreference = {
    origin: hasPlace(origin) ? origin : "", destination: hasPlace(destination) ? destination : "",
    fromDate: single("fromDate"), fromTime: single("fromTime"), passengers: count("passengers"), bags: count("bags"),
  };
  const invalidLocation = !hasPlace(origin) || !hasPlace(destination) || Array.isArray(raw.origin) || Array.isArray(raw.destination);
  const dateError = Array.isArray(raw.fromDate) || Array.isArray(raw.fromTime)
    ? "Choose a single departure date and pickup time."
    : transportDateError(preference, clock);
  const countError = partyError(preference);
  const tripError = raw.toDate || raw.toTime || (raw.trip !== undefined && raw.trip !== "one-way")
    ? "These services support one-way trips." : "";
  const error = (invalidLocation ? "Choose pickup and drop-off locations from the transport catalogue." : "")
    || transportRouteError(routes, preference) || dateError || countError || tripError;
  // Keep valid portions available for editing or a stale-slug redirect.
  if (dateError) {
    if (transportDateError({ ...preference, fromTime: "" }, clock)) preference.fromDate = "";
    preference.fromTime = "";
  }
  if (Array.isArray(raw.fromDate)) preference.fromDate = "";
  if (countError) {
    if (!Number.isInteger(preference.passengers) || preference.passengers < 1 || preference.passengers > transportLimits.passengers) preference.passengers = 1;
    if (!Number.isInteger(preference.bags) || preference.bags < 0 || preference.bags > transportLimits.bags) preference.bags = 0;
  }
  return { preference, error };
}

export function parseTransportSearch(raw: TransportSearchParams, routes: readonly TransportRoute[], groups: readonly FilterGroup[], clock = transportClock()) {
  const { preference, error } = readTransportPreference(raw, routes, clock);
  const requested = Array.isArray(raw.filter) ? raw.filter : [raw.filter];
  const filters = groups.flatMap(({ options }) => options.filter(({ id }) => requested.includes(id)).map(({ id }) => id));
  const sort = transportSortOptions.find(({ id }) => id === raw.sort)?.id ?? "recommended";
  return { criteria: { ...preference, filters, sort }, error, example: typeof raw.example === "string" ? raw.example : "" };
}

export function findTransportServices<T extends TransportService>(services: readonly T[], criteria: TransportCriteria, groups: readonly FilterGroup[]) {
  const activeGroups = groups.map(({ options }) => options.filter(({ id }) => criteria.filters.includes(id))).filter((group) => group.length);
  const matches = services.flatMap((service) => {
    const route = service.routes.find((route) => matchesTransportRoute(route, criteria));
    if (!route) return [];
    const offers = service.options.filter((option) => fitsTransportOption(option, criteria)
      && activeGroups.every((group) => group.some(({ id }) => id === service.classification.id || id === option.id)));
    const option = offers.reduce<TransportOption | undefined>((cheapest, current) =>
      !cheapest || current.fare.amountMinor < cheapest.fare.amountMinor ? current : cheapest, undefined);
    return option ? [{ service, route, option }] : [];
  });
  if (criteria.sort === "recommended") return matches;
  const direction = criteria.sort === "price-desc" ? -1 : 1;
  return matches.sort((a, b) => direction * (a.option.fare.amountMinor - b.option.fare.amountMinor));
}

export function readTransportSelection(raw: TransportSearchParams, service: TransportService, clock = transportClock()) {
  const { preference, error } = readTransportPreference(raw, service.routes, clock);
  const route = service.routes.find((route) => matchesTransportRoute(route, preference)) ?? service.routes[0];
  const explicit = service.options.find(({ id }) => id === raw.option);
  const option = explicit ?? service.options.find((option) => fitsTransportOption(option, preference)) ?? service.options[0];
  const adjusted = error || (raw.option !== undefined && !explicit ? "The requested vehicle option is unavailable for this service." : "");
  return { preference: { ...preference, origin: route.origin.id, destination: route.destination.id }, optionId: option.id, adjusted };
}

export function calculateTransportSelection(service: Pick<TransportService, "id" | "routes" | "options">, optionId: string, preference: TransportPreference, clock = transportClock()): {
  error: string; selection?: TransportSelection;
} {
  const option = service.options.find(({ id }) => id === optionId);
  if (!option) return { error: "Choose a vehicle option for this service." };
  const route = service.routes.find((route) => route.origin.id === preference.origin && route.destination.id === preference.destination);
  if (!route) return { error: "Choose a supported direction for this service." };
  const error = partyError(preference) || transportDateError(preference, clock);
  if (error) return { error };
  if (preference.passengers > option.maxPassengers) return { error: `This vehicle can take up to ${option.maxPassengers} passengers.` };
  if (preference.bags > option.maxBags) return { error: `This vehicle can take up to ${option.maxBags} luggage items.` };
  if (!preference.fromDate) return { error: "Choose a preferred departure date." };
  return {
    error: "",
    selection: {
      ...preference, serviceId: service.id, routeId: route.id, optionId,
      trip: "one-way", vehicles: 1, totalMinor: option.fare.amountMinor,
    },
  };
}
