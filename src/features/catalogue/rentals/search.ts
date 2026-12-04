import type { FilterGroup } from "@/components/search/filters";
import { isTransportDate as isRentalDate, transportClock as rentalClock } from "../transport/search";
import type { RentalInterval, RentalOffer, RentalPreference, RentalSelection, RentalTerms } from "./types";

export { isRentalDate, rentalClock };
export { formatTransportDate as formatRentalDate } from "../transport/search";

export const rentalNotice = "Example prices cover one vehicle. Confirm availability, final prices and rental terms with the operator.";
export const rentalBilling = "Example rates charge one day for each started 24-hour period.";
export const rentalSortOptions = [
  { id: "recommended", label: "Catalogue order" },
  { id: "price-asc", label: "Lowest daily rate" },
  { id: "price-desc", label: "Highest daily rate" },
] as const;
export type RentalCriteria = RentalPreference & { filters: string[]; sort: (typeof rentalSortOptions)[number]["id"] };
export type RentalFacets = Pick<RentalCriteria, "filters" | "sort">;
export type RentalParams = Record<string, string | string[] | undefined>;

export const emptyRentalPreference: RentalPreference = {
  origin: "", destination: "", fromDate: "", fromTime: "", toDate: "", toTime: "", age: 0, licence: "",
};
export const emptyRentalCriteria: RentalCriteria = { ...emptyRentalPreference, sort: "recommended", filters: [] };
const intervalKeys = ["fromDate", "fromTime", "toDate", "toTime"] as const;
const preferenceKeys = ["origin", "destination", ...intervalKeys, "age", "licence"] as const;

export function isRentalTime(time: string) {
  return /^(?:[01]\d|2[0-3]):[0-5]\d$/.test(time);
}

export function formatRentalDuration(minutes: number) {
  const days = Math.floor(minutes / 1440);
  const hours = Math.floor(minutes % 1440 / 60);
  const remainder = minutes % 60;
  return [days && `${days} ${days === 1 ? "day" : "days"}`, hours && `${hours} hr`, remainder && `${remainder} min`].filter(Boolean).join(" ");
}

export function rentalDuration(interval: RentalInterval, required = false, now = new Date()) {
  if (!required && !intervalKeys.some((key) => interval[key])) return { minutes: 0, error: "" };
  const { fromDate, fromTime, toDate, toTime } = interval;
  if (!isRentalDate(fromDate) || !isRentalTime(fromTime)) return { minutes: 0, error: "Choose a valid pickup date and time." };

  // Modern Nepal pickup and return times use the same UTC offset throughout the interval.
  const start = Date.parse(`${fromDate}T${fromTime}:00+05:45`);
  if (start < Math.floor(now.getTime() / 60000) * 60000) return { minutes: 0, error: "Choose a pickup date and time from now onward in Nepal." };
  if (!isRentalDate(toDate) || !isRentalTime(toTime)) return { minutes: 0, error: "Choose a valid return date and time." };
  const end = Date.parse(`${toDate}T${toTime}:00+05:45`);
  if (end <= start) return { minutes: 0, error: "Choose a return date and time after pickup." };
  return { minutes: (end - start) / 60000, error: "" };
}

export function rentalPrice(terms: RentalTerms, durationMinutes: number) {
  if (!Number.isSafeInteger(durationMinutes) || durationMinutes <= 0) return { error: "Choose a valid rental duration." };
  if (terms.minimumMinutes !== undefined && durationMinutes < terms.minimumMinutes) {
    return { error: `Choose a rental of at least ${formatRentalDuration(terms.minimumMinutes)}.` };
  }
  if (terms.maximumMinutes !== undefined && durationMinutes > terms.maximumMinutes) {
    return { error: `Choose a rental of up to ${formatRentalDuration(terms.maximumMinutes)}.` };
  }
  const billableUnits = Math.ceil(durationMinutes / 1440);
  return { error: "", price: {
    billableUnits, durationMinutes, unitAmountMinor: terms.rate.amountMinor,
    totalMinor: terms.rate.amountMinor * billableUnits,
    refundableDepositMinor: terms.refundableDepositMinor,
  } };
}

export type RentalRoute = Pick<RentalOffer, "pickup" | "returns">;

export function rentalLocations(offers: readonly RentalRoute[]) {
  return [...new Map(offers.map(({ pickup }) => [pickup.id, pickup])).values()];
}

export function alternateRentalReturns(offers: readonly RentalRoute[], origin: string) {
  return [...new Map(offers.filter(({ pickup }) => pickup.id === origin)
    .flatMap(({ returns }) => returns.filter(({ id }) => id !== origin))
    .map((place) => [place.id, place] as const)).values()];
}

export function matchesRentalRoute(offer: RentalRoute, { origin, destination }: Pick<RentalPreference, "origin" | "destination">) {
  return (!origin || offer.pickup.id === origin) && (!destination || offer.returns.some(({ id }) => id === destination));
}

export function rentalSearchError(offers: readonly RentalRoute[], preference: RentalPreference, requirePickup = false) {
  if (!preference.origin && (requirePickup || preference.destination)) return "Choose a pickup location.";
  if (!offers.some((offer) => matchesRentalRoute(offer, preference))) return "No rental example supports this pickup and return combination.";
  return rentalDuration(preference).error;
}

export function calculateRentalSelection(offer: RentalOffer, optionId: string, preference: RentalPreference, now = new Date()): {
  error: string; selection?: RentalSelection;
} {
  if (offer.option.id !== optionId) return { error: "Choose a rental option for this vehicle." };
  if (offer.pickup.id !== preference.origin || !matchesRentalRoute(offer, preference)) {
    return { error: "Choose a supported pickup and return for this vehicle." };
  }
  if (preference.age && preference.age < (offer.option.terms.minimumAge ?? 0)) {
    return { error: "The entered age is below this rental example’s minimum." };
  }
  const { minutes, error } = rentalDuration(preference, true, now);
  if (error) return { error };
  const quote = rentalPrice(offer.option.terms, minutes);
  if (!quote.price) return { error: quote.error };
  return { error: "", selection: {
    ...preference, ...quote.price, listingId: offer.id, optionId, quantity: 1, destination: preference.destination || preference.origin,
  } };
}

export function rentalHref(path: string, preference: Partial<RentalCriteria> = {}, options?: { optionId?: string; example?: string }) {
  const params = new URLSearchParams();
  for (const key of preferenceKeys) {
    if (preference[key] && !(key === "destination" && preference.destination === preference.origin)) params.set(key, String(preference[key]));
  }
  for (const filter of preference.filters ?? []) params.append("filter", filter);
  if (preference.sort && preference.sort !== "recommended") params.set("sort", preference.sort);
  if (options?.optionId) params.set("option", options.optionId);
  if (options?.example) params.set("example", options.example);
  return `${path}${params.size ? `?${params}` : ""}${options?.example ? "#vehicle-example" : ""}`;
}

function readPreference(raw: RentalParams): RentalPreference {
  const single = (key: string) => typeof raw[key] === "string" ? raw[key] : "";
  const age = single("age");
  const licence = single("licence");
  return {
    origin: single("origin"), destination: single("destination"),
    fromDate: single("fromDate"), fromTime: single("fromTime"), toDate: single("toDate"), toTime: single("toTime"),
    age: /^\d{1,3}$/.test(age) && +age >= 1 && +age <= 120 ? +age : 0,
    licence: licence === "nepal" || licence === "other" ? licence : "",
  };
}

export function readRentalFacets(raw: RentalParams, groups: readonly FilterGroup[]): RentalFacets {
  const requestedFilters = Array.isArray(raw.filter) ? raw.filter : [raw.filter];
  const sort = rentalSortOptions.find(({ id }) => id === raw.sort)?.id ?? "recommended";
  const filters = groups.flatMap(({ options }) => options.filter(({ id }) => requestedFilters.includes(id)).map(({ id }) => id));
  return { sort, filters };
}

export function parseRentalSearch(raw: RentalParams, offers: readonly RentalOffer[], groups: readonly FilterGroup[]) {
  const preference = readPreference(raw);
  const error = preferenceKeys.some((key) => Array.isArray(raw[key])) ? "Enter one value for each rental preference."
    : raw.age && !preference.age ? "Enter an age between 1 and 120."
    : raw.licence && !preference.licence ? "Choose a supported licence country preference."
    : rentalSearchError(offers, preference);
  return { criteria: { ...preference, ...readRentalFacets(raw, groups) }, error, example: typeof raw.example === "string" ? raw.example : undefined };
}

export function readRentalSelection(raw: RentalParams, offer: RentalOffer) {
  const value = readPreference(raw);
  const routeFits = matchesRentalRoute(offer, value);
  const clock = rentalClock();
  const pickupValid = !value.fromDate || (isRentalDate(value.fromDate) && value.fromDate >= clock.date);
  const pickupTimeValid = isRentalTime(value.fromTime) && (value.fromDate !== clock.date || value.fromTime >= clock.time);
  const optionId = raw.option === offer.option.id ? offer.option.id : undefined;
  const preference: RentalPreference = {
    ...value, origin: offer.pickup.id, destination: routeFits && value.destination !== offer.pickup.id ? value.destination : "",
    fromDate: pickupValid ? value.fromDate : "", fromTime: pickupValid && pickupTimeValid ? value.fromTime : "",
    toDate: isRentalDate(value.toDate) ? value.toDate : "", toTime: isRentalTime(value.toTime) ? value.toTime : "",
  };
  const adjusted = !routeFits || (raw.option !== undefined && !optionId) || preferenceKeys.some((key) =>
    Array.isArray(raw[key]) || (key !== "origin" && key !== "destination" && raw[key] !== undefined && raw[key] !== String(preference[key])));
  return { preference, optionId, adjusted };
}

export function findRentals<T extends RentalOffer>(offers: readonly T[], criteria: RentalCriteria, groups: readonly FilterGroup[]) {
  const facets = groups.map(({ options }) => options.filter(({ id }) => criteria.filters.includes(id))).filter((options) => options.length);
  const { minutes } = rentalDuration(criteria);
  const matches = offers.filter((offer) => {
    const { terms, specifications, vehicleClass } = offer.option;
    const attributes = [vehicleClass.id, specifications.transmission.toLowerCase()];
    return matchesRentalRoute(offer, criteria)
      && (!criteria.age || criteria.age >= (terms.minimumAge ?? 0))
      && facets.every((options) => options.some(({ id }) => attributes.includes(id)))
      && (!minutes || !rentalPrice(terms, minutes).error);
  });
  if (criteria.sort === "recommended") return matches;
  const order = criteria.sort === "price-desc" ? -1 : 1;
  return matches.sort((a, b) => order * (a.option.terms.rate.amountMinor - b.option.terms.rate.amountMinor));
}
