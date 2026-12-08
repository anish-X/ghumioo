import { supportsConsumerQuotation, type ConsumerQuotationCategory } from "@/config/category-capabilities";
import { destinations } from "@/config/destinations";
import { isTransportDate, transportClock, type TransportSearchParams } from "@/features/catalogue/transport/search";

export const requestsPath = "/account/travel-requests";
export const newRequestPath = `${requestsPath}/new`;
export const planningDestinations = [...destinations.map(({ id, label }) => ({ id: String(id), label })), { id: "mustang", label: "Mustang" }];
export const maxBudgetMinor = 100_000_000_000; // Safety limit of NPR 1 billion per request.
export const maxTravellers = 200;
export const maxDuration = 365;

export const requestBudgetModes = {
  maximum: "Strict maximum",
  flexible: "Flexible budget",
  estimate: "Planning estimate",
} as const;

export const requestStatusLabels = {
  draft: "Draft",
  submitted: "Awaiting matching",
  cancelled: "Cancelled",
} as const;

export function budgetToMinor(value: string) {
  if (!/^(?:\d{1,10}(?:\.\d{1,2})?|\.\d{1,2})$/.test(value)) return undefined;
  const [whole = "0", fraction = ""] = value.split(".");
  const minor = Number(whole) * 100 + Number(fraction.padEnd(2, "0"));
  return minor > 0 && minor <= maxBudgetMinor ? minor : undefined;
}

const npr = new Intl.NumberFormat("en-NP", { maximumFractionDigits: 2 });
export function formatRequestBudget(minor: number) {
  return `NPR ${npr.format(minor / 100)}`;
}

export function planningPlace(id: string) {
  return planningDestinations.find((place) => place.id === id)?.label;
}

export type PublicPlan = {
  destination?: string;
  fromDate?: string;
  passengers?: number;
  duration?: number;
  service?: ConsumerQuotationCategory;
  budget?: string;
};

function boundedInteger(value: unknown, maximum: number) {
  if (typeof value !== "string" || !/^\d{1,3}$/.test(value)) return undefined;
  const count = Number(value);
  return count > 0 && count <= maximum ? count : undefined;
}

export function readPublicPlan(input: TransportSearchParams): PublicPlan {
  if (input.plan !== "1") return {};
  const { destination, fromDate, passengers, duration, service, budget } = input;
  return {
    destination: typeof destination === "string" && planningPlace(destination) ? destination : undefined,
    fromDate: typeof fromDate === "string" && isTransportDate(fromDate) && fromDate >= transportClock().date ? fromDate : undefined,
    passengers: boundedInteger(passengers, maxTravellers),
    duration: boundedInteger(duration, maxDuration),
    service: supportsConsumerQuotation(service) ? service : undefined,
    budget: typeof budget === "string" && budgetToMinor(budget) !== undefined ? budget : undefined,
  };
}

export function publicPlanHref(path: string, plan: PublicPlan) {
  const query = new URLSearchParams({ plan: "1" });
  for (const [key, value] of Object.entries(plan)) {
    if (value !== undefined) query.set(key, String(value));
  }
  return `${path}?${query}`;
}
