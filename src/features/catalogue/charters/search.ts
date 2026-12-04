import type { FilterGroup } from "@/components/search/filters";
import {
  defaultTransportPreference, matchesTransportRoute, transportClock, transportDateError,
  transportHref, transportRouteError, transportSortOptions, type TransportSearchParams,
} from "../transport/search";
import type { TransportPlace } from "@/features/catalogue/transport/types";
import type { CharterItinerary, CharterPreference, CharterRoute, CharterSelection, CharterService, CharterVehicle } from "./types";

export const charterPath = "/categories/bus-rentals";
export const charterSearchPath = `${charterPath}/search`;
export const charterPriceUnit = "vehicle / one-way trip";
export const charterNotice = "Example fare and vehicle capacity. Availability and final terms require supplier confirmation.";
export const charterLimits = { passengers: 56, bags: 50 };
export const charterSortOptions = transportSortOptions;

export interface CharterCriteria extends CharterPreference {
  filters: string[];
  sort: (typeof charterSortOptions)[number]["id"];
}

export const defaultCharterCriteria: CharterCriteria = {
  ...defaultTransportPreference, filters: [], sort: "recommended",
};
export const charterHref = transportHref;

const capacityFilters = [
  { id: "seats-30", group: "Seating capacity", label: "30 seats or more", matches: (vehicle: CharterVehicle) => vehicle.seats >= 30 },
  { id: "bags-20", group: "Luggage capacity", label: "20 bags or more", matches: (vehicle: CharterVehicle) => (vehicle.bags ?? 0) >= 20 },
] as const;

export function charterFilterGroups(classes: FilterGroup): FilterGroup[] {
  return [classes, ...capacityFilters.map(({ id, group, label }) => ({
    id, label: group, options: [{ id, label }],
  }))];
}

export function charterPartyError({ passengers, bags }: CharterPreference) {
  if (!Number.isInteger(passengers) || passengers < 1 || passengers > charterLimits.passengers) {
    return `Enter a group size between 1 and ${charterLimits.passengers} passengers.`;
  }
  if (!Number.isInteger(bags) || bags < 0 || bags > charterLimits.bags) {
    return `Enter a luggage count between 0 and ${charterLimits.bags} bags.`;
  }
  return "";
}

export function charterCapacityError(vehicle: CharterVehicle, { passengers, bags }: CharterPreference) {
  if (passengers > vehicle.seats) return `This vehicle seats up to ${vehicle.seats} passengers.`;
  if (bags > 0 && vehicle.bags === undefined) return "Luggage capacity needs supplier confirmation.";
  if (vehicle.bags !== undefined && bags > vehicle.bags) return `This vehicle carries up to ${vehicle.bags} bags.`;
  return "";
}

export function readCharterPreference(raw: TransportSearchParams, places: readonly TransportPlace[], clock = transportClock()) {
  const issues: string[] = [];
  const stop = (key: "origin" | "destination") => {
    const value = raw[key];
    if (typeof value === "string" && places.some(({ id }) => id === value)) return value;
    if (value) issues.push("Choose pickup and drop-off locations from the charter catalogue.");
    return "";
  };
  const count = (key: "passengers" | "bags", minimum: number) => {
    const value = raw[key];
    if (value === undefined) return minimum;
    const number = typeof value === "string" && /^\d{1,3}$/.test(value) ? Number(value) : NaN;
    if (number >= minimum && number <= charterLimits[key]) return number;
    issues.push(key === "passengers"
      ? `Enter a group size between 1 and ${charterLimits.passengers} passengers.`
      : `Enter a luggage count between 0 and ${charterLimits.bags} bags.`);
    return minimum;
  };
  const preference: CharterPreference = {
    origin: stop("origin"), destination: stop("destination"),
    passengers: count("passengers", 1), bags: count("bags", 0),
    fromDate: typeof raw.fromDate === "string" ? raw.fromDate : "",
    fromTime: typeof raw.fromTime === "string" ? raw.fromTime : "",
  };
  const dateError = Array.isArray(raw.fromDate) || Array.isArray(raw.fromTime)
    ? "Choose a valid departure date and time." : transportDateError(preference, clock);
  if (dateError) {
    issues.push(dateError);
    if (Array.isArray(raw.fromDate) || transportDateError({ ...preference, fromTime: "" }, clock)) preference.fromDate = "";
    preference.fromTime = "";
  }
  return { preference, error: issues[0] ?? "" };
}

export function parseCharterSearch(raw: TransportSearchParams, places: readonly TransportPlace[], groups: readonly FilterGroup[]) {
  const { preference, error } = readCharterPreference(raw, places);
  const filters = Array.isArray(raw.filter) ? raw.filter : [raw.filter];
  const sort = charterSortOptions.find(({ id }) => raw.sort === id)?.id ?? "recommended";
  return {
    criteria: {
      ...preference, sort,
      filters: groups.flatMap(({ options }) => options.filter(({ id }) => filters.includes(id)).map(({ id }) => id)),
    },
    error: error || (preference.origin && preference.origin === preference.destination ? "Choose different pickup and drop-off locations." : ""),
    example: typeof raw.example === "string" ? raw.example : "",
  };
}

export function compareCharters<T extends CharterService>(services: readonly T[], criteria: CharterCriteria) {
  const classes = criteria.filters.filter((id) => id === "coach" || id === "minibus");
  const matches = services.flatMap((service) => {
    const route = service.routes.find((option) => matchesTransportRoute(option, criteria));
    if (!route || charterCapacityError(service.vehicle, criteria)) return [];
    if (classes.length && !classes.includes(service.vehicle.id)) return [];
    if (capacityFilters.some(({ id, matches }) => criteria.filters.includes(id) && !matches(service.vehicle))) return [];
    return [{ service, route }];
  });
  if (criteria.sort !== "recommended") {
    const order = criteria.sort === "price-asc" ? 1 : -1;
    matches.sort((a, b) => order * (a.service.terms.fare.amountMinor - b.service.terms.fare.amountMinor));
  }
  return matches;
}

export function reviewCharter(service: Pick<CharterService, "id" | "routes" | "vehicle" | "terms">, preference: CharterPreference, {
  itinerary = "one-way", vehicles = 1, clock = transportClock(),
}: { itinerary?: CharterItinerary; vehicles?: number; clock?: ReturnType<typeof transportClock> } = {}): CharterSelection {
  const issue = charterPartyError(preference) || transportDateError(preference, clock);
  if (issue) return { status: "invalid", reason: issue };
  if (itinerary !== "one-way" || vehicles !== 1) {
    return { status: "quotation-required", reason: "Ask for a custom quote for this itinerary or multiple vehicles." };
  }
  const routeIssue = transportRouteError(service.routes, preference, true);
  const route = service.routes.find((entry) => matchesTransportRoute(entry, preference));
  const capacityIssue = charterCapacityError(service.vehicle, preference);
  if (routeIssue || !route || capacityIssue) {
    return { status: "quotation-required", reason: capacityIssue || "Ask for a custom quote for this route." };
  }
  if (!preference.fromDate) return { status: "invalid", reason: "Choose a departure date to review your charter." };
  return {
    status: "example", serviceId: service.id, vehicleOptionId: service.vehicle.id, routeId: route.id,
    preference, vehicles: 1, currency: service.terms.fare.currency, totalMinor: service.terms.fare.amountMinor,
  };
}

export function charterDetailRoute(routes: readonly CharterRoute[], preference: CharterPreference) {
  return routes.find((route) => matchesTransportRoute(route, preference));
}
