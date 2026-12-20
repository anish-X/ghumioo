import { z } from "zod";
import { consumerQuotationScopeMessage, supportsConsumerQuotation } from "@/config/category-capabilities";
import { categories } from "@/config/categories";
import { isTransportDate, transportClock } from "@/features/catalogue/transport/search";
import { attributesIssue, attributesSchema } from "@/features/service-scope/contract";
import { serviceScheduleIssue, serviceScheduleSchema } from "./service-schedule";
import { maxBudgetMinor, maxDuration, maxTravellers, planningPlace } from "./planning";

const text = (max: number) => z.string().trim().max(max, `Use at most ${max} characters.`).refine((value) => !value.includes("\0"), "Remove unsupported characters.");
export const draftPlaceSchema = z.strictObject({ known: text(100).refine((id) => !id || Boolean(planningPlace(id)), "Choose a known location."), custom: text(100) })
  .refine(({ known, custom }) => !known || !custom, "Choose a known location or enter a custom location.");
const place = draftPlaceSchema;
const calendarDate = z.string().refine((value) => !value || (value >= "2000-01-01" && isTransportDate(value)), "Enter a valid calendar date.");
const localTime = z.string().regex(/^(?:|(?:[01]\d|2[0-3]):[0-5]\d)$/, "Enter a valid local time.");
const duration = z.number().int().min(1).max(maxDuration);
const amount = z.number().int().min(1).max(maxBudgetMinor).nullable();
const category = z.enum(categories.map(({ id }) => id));

export const serviceDraft = z.strictObject({
  category,
  quantity: z.number().int().min(1).max(maxTravellers),
  required: z.boolean(),
  preference: text(100),
  details: text(500),
  budgetMinor: amount,
  attributes: attributesSchema.optional(),
  locations: z.array(place).max(4).optional(),
  matchingLocation: place.optional(),
  schedule: serviceScheduleSchema.optional(),
});

export const draftSchema = z.strictObject({
  destination: place,
  additionalDestinations: z.array(place).max(8).optional(),
  startingLocation: place,
  dateMode: z.enum(["exact", "flexible"]),
  departure: calendarDate,
  departureTime: localTime,
  returnDate: calendarDate,
  duration: duration.nullable(),
  adults: z.number().int().min(1).max(maxTravellers),
  children: z.number().int().min(0).max(maxTravellers - 1),
  budgetMinor: amount,
  budgetMode: z.enum(["maximum", "flexible", "estimate"]),
  pickup: text(240),
  dropoff: text(240),
  transport: text(500),
  accommodation: text(500),
  requirements: text(800),
  notes: text(1500),
  luggage: z.number().int().min(0).max(200).nullable(),
  vehicle: z.enum(["", "minibus", "coach"]),
  routeType: z.enum(["", "one-way", "return", "multi-day", "multiple-stops"]),
  itineraryMode: z.enum(["flexible", "planned"]).optional(),
  stops: z.array(z.strictObject({ location: place, day: duration.nullable(), details: text(240) })).max(12),
  services: z.array(serviceDraft).max(categories.length),
  step: z.number().int().min(0).max(4),
}).superRefine((draft, context) => {
  const issue = (path: string, message: string) => context.addIssue({ code: "custom", path: [path], message });
  if (draft.adults + draft.children > maxTravellers) issue("adults", `Enter no more than ${maxTravellers} travellers in total.`);
  if (draft.dateMode === "flexible" && (draft.departure || draft.departureTime || draft.returnDate)) issue("dateMode", "Clear exact dates when choosing flexible dates.");
  if (!draft.departure && (draft.departureTime || draft.returnDate)) issue("departure", "Add a departure date before entering a pickup time or return date.");
  if (draft.departure && draft.returnDate && (tripDays(draft) < 1 || tripDays(draft) > maxDuration)) {
    issue("returnDate", "Choose a return date on or after departure within 365 days.");
  }
  if (new Set(draft.services.map(({ category }) => category)).size !== draft.services.length) issue("services", "Add each service category only once.");
  for (const service of draft.services) {
    if (service.category === "tours-experiences" && service.schedule?.party &&
        service.quantity !== service.schedule.party.adults + service.schedule.party.children) {
      issue("services", "Tour quantity must match the service participant count.");
    }
    const message = service.attributes && attributesIssue(service.category, "request", service.attributes);
    if (message) issue("services", message);
  }
});

export type RequestDraft = z.infer<typeof draftSchema>;
export type DraftPlace = RequestDraft["destination"];
export type ServiceDraft = z.infer<typeof serviceDraft>;
export const placeValue = ({ known, custom }: DraftPlace) => known || custom;
export const placeLabel = ({ known, custom }: DraftPlace) => planningPlace(known) ?? custom;

export function tripDays(draft: Pick<RequestDraft, "departure" | "returnDate" | "duration">) {
  if (draft.departure && draft.returnDate) {
    return 1 + (Date.parse(draft.returnDate) - Date.parse(draft.departure)) / 86_400_000;
  }
  return draft.duration ?? 0;
}

export function essentialsIssue(draft: RequestDraft, startingLocationOptional = false) {
  const clock = transportClock();
  if (!placeValue(draft.destination)) return "Choose or enter your primary destination.";
  if (!startingLocationOptional && !placeValue(draft.startingLocation)) return "Choose or enter your starting location.";
  if (draft.dateMode === "exact" && (!draft.departure || draft.departure < clock.date)) return "Choose a departure date today or later in Nepal.";
  if (draft.departure === clock.date && draft.departureTime && draft.departureTime < clock.time) return "Choose a departure time later today in Nepal.";
  if (!tripDays(draft)) return "Enter a return date or trip duration.";
}

export const allocatedBudget = (draft: RequestDraft) =>
  draft.services.reduce((sum, line) => sum + (line.budgetMinor ?? 0), 0);

export function itineraryIssue(draft: RequestDraft) {
  if (draft.itineraryMode === "planned" && !draft.stops.length) return "Add a stop or choose a flexible itinerary.";
  if (draft.stops.some(({ day, location }) => !placeValue(location) || (day && day > tripDays(draft)))) {
    return "Give each stop a location and choose a day within the trip.";
  }
}

export function budgetIssue(draft: RequestDraft) {
  if (draft.budgetMinor === null && allocatedBudget(draft)) return "Enter a private total budget to use service-level allocations.";
  if (draft.budgetMinor !== null && allocatedBudget(draft) > draft.budgetMinor) return "Service allocations exceed the total trip budget.";
}

export function quotationScopeIssue(draft: RequestDraft) {
  if (draft.services.some(({ category }) => !supportsConsumerQuotation(category))) return consumerQuotationScopeMessage;
}

export function submissionIssue(draft: RequestDraft, serviceMatching = false) {
  return quotationScopeIssue(draft) || essentialsIssue(draft, serviceMatching) || (!draft.services.length ? "Add at least one requested service." : undefined) ||
    draft.services.flatMap(({ category, schedule }) => schedule ? [serviceScheduleIssue(category, schedule)] : []).find(Boolean) ||
    itineraryIssue(draft) || budgetIssue(draft);
}

export function blankDraft(): RequestDraft {
  return {
    destination: { known: "", custom: "" }, startingLocation: { known: "", custom: "" },
    dateMode: "flexible", departure: "", departureTime: "", returnDate: "", duration: null,
    adults: 1, children: 0, budgetMinor: null, budgetMode: "estimate",
    pickup: "", dropoff: "", transport: "", accommodation: "", requirements: "", notes: "",
    luggage: null, vehicle: "", routeType: "", stops: [], services: [], step: 0,
  };
}

export function blankService(category: ServiceDraft["category"]): ServiceDraft {
  return { category, quantity: 1, required: true, preference: "", details: "", budgetMinor: null };
}
