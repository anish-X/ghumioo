import { z } from "zod";
import type { CategoryId } from "@/config/categories";
import { isTransportDate } from "@/features/catalogue/transport/search";
import { opportunitiesPath, type OpportunityProjection } from "@/features/opportunities/contract";
import { serviceContracts } from "@/features/service-scope/contract";
import { supplierPath } from "@/features/supplier-onboarding/application";
import { tourBillingUnits, tourSchema } from "./tour";
import { hotelChargeTotal, hotelDraftSchema, hotelOfferSchema, hotelRoomOccupancy, type HotelGuests, type HotelOffer } from "./hotel";

export const quotationPath = (organizationId: string, opportunityId: string) => `${opportunitiesPath(organizationId)}/${opportunityId}/quotation`;
export const supplierQuotationsPath = (organizationId: string) => `${supplierPath(organizationId)}/quotations`;

const quotationUnits = {
  "hotels-stays": "per room for the whole stay",
  transport: "per transfer for the full service",
  "self-drive-cars": "per vehicle for the full rental",
  "bus-rentals": "per vehicle for the full charter",
  "bike-scooter-rentals": "per vehicle for the full rental",
  "tours-experiences": "per participant for the full experience",
  adventure: "per participant for the full experience",
  wildlife: "per participant for the full experience",
  "attraction-tickets": "per ticket for the full admission period",
  "club-tickets": "per ticket for the full admission period",
  "mela-tickets": "per ticket for the full admission period",
  "event-tickets": "per ticket for the full admission period",
  "swimming-pools": "per ticket for the full admission period",
  "spa-wellness": "per appointment for the full treatment",
} satisfies Record<CategoryId, string>;

export function quotationPriceUnit(category: CategoryId) {
  return quotationUnits[category];
}

export function quotationRevisionStatus(revision: { withdrawnAt: Date | null; validUntil: Date }, now: Date, current = true): "Withdrawn" | "Superseded" | "Expired" | "Submitted" {
  if (revision.withdrawnAt) return "Withdrawn";
  if (!current) return "Superseded";
  return revision.validUntil <= now ? "Expired" : "Submitted";
}
export const maxQuotationMinor = 100_000_000_000;
export const maxQuotationVersions = 20;
export const validityOptions = ["24", "48", "72"] as const;

const choice = (key: string, label: string, options: readonly string[]) => ({ key, label, options });
const count = (key: string, label: string, maximum: number) => ({ key, label, maximum });
const yesNo = ["Included", "Excluded"] as const;
const fuel = choice("fuel", "Fuel", yesNo);
const driver = choice("driver", "Driver", yesNo);
const seats = count("seats", "Seats per vehicle", 200);
const route = choice("route", "Route scope", ["One way", "Return", "Multiple stops"]);
const rentalDays = count("days", "Rental duration (days)", 365);
const experience = [count("hours", "Duration (hours)", 720), choice("group", "Group arrangement", ["Private group", "Shared group"]), choice("guide", "Guide", yesNo)];
const session = choice("session", "Session", ["Morning", "Afternoon", "Evening", "Any time during operating hours"]);

const offerDetails = {
  "hotels-stays": [choice("room", "Room type", ["Single", "Double", "Twin", "Triple", "Family", "Suite", "Dormitory"]), count("occupancy", "Guests per room", 200), count("nights", "Nights", 365),
    choice("meals", "Meal plan", ["Room only", "Breakfast", "Half board", "Full board"])],
  transport: [seats, route, driver, fuel],
  "self-drive-cars": [seats, rentalDays, choice("transmission", "Transmission", ["Automatic", "Manual"]), fuel],
  "bus-rentals": [seats, route, driver, fuel],
  "bike-scooter-rentals": [seats, rentalDays, fuel],
  "tours-experiences": [...experience, count("capacity", "Maximum participants", 200)],
  adventure: [...experience, choice("level", "Experience level", ["First time", "Some experience", "Experienced"])],
  wildlife: experience,
  "attraction-tickets": [session],
  "club-tickets": [session],
  "mela-tickets": [session, count("days", "Admission duration (days)", 365)],
  "event-tickets": [session, count("days", "Admission duration (days)", 365)],
  "swimming-pools": [session],
  "spa-wellness": [session, count("minutes", "Treatment duration (minutes)", 720)],
} satisfies Record<CategoryId, readonly (ReturnType<typeof choice> | ReturnType<typeof count>)[]>;

const serviceConditions: Partial<Record<CategoryId, string>> = {
  "hotels-stays": "Check-in and check-out conditions",
  transport: "Pickup and drop-off conditions",
  "self-drive-cars": "Pickup and return conditions",
  "bus-rentals": "Pickup and drop-off conditions",
  "bike-scooter-rentals": "Pickup and return conditions",
  "attraction-tickets": "Entry conditions",
  "club-tickets": "Entry conditions",
  "mela-tickets": "Entry conditions",
  "event-tickets": "Entry conditions",
  "swimming-pools": "Entry conditions",
  "spa-wellness": "Appointment conditions",
};

export function quotationFields(category: CategoryId) {
  const { typeLabel, types } = serviceContracts[category];
  return category === "hotels-stays" ? offerDetails[category] : [choice("subtype", typeLabel, types), ...offerDetails[category]];
}

export const quotationConditionsLabel = (category: CategoryId) => serviceConditions[category] ?? "Service conditions";

const text = (length: number) => z.string().trim().max(length).refine((value) =>
  ![...value].some((character) => character < " " && !["\t", "\n", "\r"].includes(character)));
const short = text(120);
const note = text(1200);
export const draftSchema = z.strictObject({
  quantity: z.number().int().min(1).max(200),
  details: z.record(z.string().max(24), text(64)),
  serviceDate: z.union([z.literal(""), z.string().refine(isTransportDate)]),
  availabilityConditions: note,
  confirmed: z.boolean(),
  unitPrice: text(16),
  charge: text(16),
  chargeLabel: short,
  inclusions: note,
  exclusions: note,
  terms: note,
  validityHours: z.enum(validityOptions),
  hotel: hotelDraftSchema.optional(),
  tour: tourSchema.optional(),
});
export type QuotationDraft = z.infer<typeof draftSchema>;
export type QuotationErrors = Partial<Record<keyof QuotationDraft | `detail-${string}` | `hotel-${string}` | `tour-${string}`, string>>;

export function emptyQuotation(projection: OpportunityProjection): QuotationDraft {
  return { quantity: projection.quantity, details: {}, serviceDate: "", availabilityConditions: "", confirmed: false,
    unitPrice: "", charge: "", chargeLabel: "", inclusions: "", exclusions: "", terms: "", validityHours: "24" };
}

export const offerSchema = z.strictObject({
  details: z.record(z.string().max(24), z.union([z.string().max(64), z.number().int().positive().max(720)])),
  availability: z.discriminatedUnion("mode", [
    z.strictObject({ mode: z.literal("dated"), start: z.string().refine(isTransportDate), end: z.string().refine(isTransportDate) }),
    z.strictObject({ mode: z.literal("conditional"), conditions: note.refine(Boolean) }),
  ]),
  chargeLabel: short, inclusions: note, exclusions: note, terms: note.refine(Boolean), hotel: hotelOfferSchema.optional(), tour: tourSchema.optional(),
});
export type QuotationOffer = z.infer<typeof offerSchema>;
export type QuotationPrice = { quantity: number; unitPriceMinor: number; chargeMinor: number; subtotalMinor: number; totalMinor: number };

const minorPerRupee = BigInt(100);

export function moneyToMinor(value: string): number | undefined {
  if (!/^\d{1,10}(?:\.\d{1,2})?$/.test(value)) return;
  const [whole = "0", fraction = ""] = value.split(".");
  const minor = BigInt(whole) * minorPerRupee + BigInt(fraction.padEnd(2, "0"));
  if (minor <= BigInt(maxQuotationMinor)) return Number(minor);
}

export function minorToMoney(minor: number) {
  const amount = BigInt(minor);
  return `${amount / minorPerRupee}.${(amount % minorPerRupee).toString().padStart(2, "0")}`;
}

const npr = new Intl.NumberFormat("en-NP");
export function quotationMoney(minor: number) {
  const amount = BigInt(minor);
  return `NPR ${npr.format(amount / minorPerRupee)}.${(amount % minorPerRupee).toString().padStart(2, "0")}`;
}

export function quotationPrice(quantity: number, unitPriceMinor: number, chargeMinor: number, billableUnits = quantity): QuotationPrice | undefined {
  if (![quantity, unitPriceMinor, chargeMinor, billableUnits].every(Number.isSafeInteger) || quantity < 1 || quantity > 200 || unitPriceMinor < 1 || chargeMinor < 0 || billableUnits < 1 || billableUnits > quantity) return;
  const subtotal = BigInt(billableUnits) * BigInt(unitPriceMinor);
  const total = subtotal + BigInt(chargeMinor);
  if (total <= BigInt(maxQuotationMinor)) return { quantity, unitPriceMinor, chargeMinor, subtotalMinor: Number(subtotal), totalMinor: Number(total) };
}

export function hotelQuotationPrice(rooms: number, nights: number, hotel: Pick<HotelOffer, "rateMinor" | "feeMinor" | "feeBasis" | "taxMinor" | "taxBasis">) {
  if (!Number.isInteger(nights) || nights < 1 || nights > 365) return;
  const fees = hotelChargeTotal(hotel.feeMinor, hotel.feeBasis, rooms, nights);
  const taxes = hotelChargeTotal(hotel.taxMinor, hotel.taxBasis, rooms, nights);
  return quotationPrice(rooms, hotel.rateMinor * nights, fees + taxes);
}

export function quotationDraftPrice(draft: QuotationDraft) {
  const unit = moneyToMinor(draft.unitPrice);
  const charge = draft.charge === "" ? 0 : moneyToMinor(draft.charge);
  if (!unit || charge === undefined) return;
  if (draft.tour) return quotationPrice(draft.quantity, unit, charge * (draft.tour.feeUnit === "Per person" ? draft.quantity : 1), tourBillingUnits(draft.tour,draft.quantity));
  if (!draft.hotel) return quotationPrice(draft.quantity, unit, charge);
  const taxMinor = draft.hotel.tax === "" ? 0 : moneyToMinor(draft.hotel.tax);
  if (taxMinor === undefined) return;
  return hotelQuotationPrice(draft.quantity, Number(draft.details.nights), { ...draft.hotel, rateMinor: unit, feeMinor: charge, taxMinor });
}

export function checkDraftScope(projection: OpportunityProjection, draft: QuotationDraft) {
  return draft.quantity === projection.quantity && Object.keys(draft.details).every((key) => quotationFields(projection.category).some((field) => field.key === key)) &&
    (!draft.hotel || projection.category === "hotels-stays") &&
    (!draft.tour || projection.category === "tours-experiences") &&
    (projection.dates.mode === "exact" ? !draft.availabilityConditions : !draft.serviceDate);
}

export function validateQuotation(projection: OpportunityProjection, draft: QuotationDraft, today: string, guests?: HotelGuests) {
  const errors: QuotationErrors = {};
  if (draft.quantity !== projection.quantity) errors.quantity = "Offer the full requested quantity.";
  const details: QuotationOffer["details"] = {};
  for (const field of quotationFields(projection.category).filter(({key}) => key !== "capacity" || projection.category !== "tours-experiences" || draft.tour)) {
    const value = draft.details[field.key] ?? "";
    if ("maximum" in field) {
      if (!/^\d{1,3}$/.test(value) || Number(value) < 1 || Number(value) > field.maximum) errors[`detail-${field.key}`] = `Enter a whole number from 1 to ${field.maximum}.`;
      else details[field.key] = Number(value);
    } else if (!field.options.includes(value)) errors[`detail-${field.key}`] = `Choose ${field.label.toLowerCase()}.`;
    else details[field.key] = value;
  }

  const mobility = projection.category === "transport" || projection.category === "bus-rentals";
  if (mobility && projection.schedule && Number(details.seats) * draft.quantity < projection.travellers) {
    errors["detail-seats"] = "Provide enough seats for the full requested party.";
  }
  if (projection.schedule?.hours && Number(details.hours) !== projection.schedule.hours) {
    errors["detail-hours"] = "Quote the exact requested tour duration.";
  }
  const span = Number(details.nights ?? 0) + (Number(details.days ?? (Math.ceil(Number(details.hours ?? 0) / 24) || 1)) - 1);
  let availability: QuotationOffer["availability"];
  if (projection.dates.mode === "exact") {
    const { start, end } = projection.dates;
    const offered = draft.serviceDate;
    const last = new Date(`${offered}T00:00:00Z`);
    last.setUTCDate(last.getUTCDate() + span);
    const finalDay = mobility && projection.schedule?.dated && end ? end : Number.isFinite(last.getTime()) ? last.toISOString().split("T")[0]! : "";
    if (!isTransportDate(offered) || offered < start || offered <= today || finalDay > (end ?? start)) {
      errors.serviceDate = "Choose a future service date that fits the full service duration within the requested window.";
    }
    if (projection.schedule?.dated && (offered !== start || finalDay !== (end ?? start))) {
      errors.serviceDate = "Match the exact service dates the traveller requested.";
    }
    if (draft.hotel && (offered !== start || finalDay !== end)) {
      errors.serviceDate = "Match check-in and check-out to the full requested stay. Adjust the number of nights if needed.";
    }
    availability = { mode: "dated", start: offered, end: finalDay };
  } else {
    if (!draft.availabilityConditions) errors.availabilityConditions = "Describe when you can fulfil the offer and what needs reconfirmation.";
    if (span >= projection.dates.durationDays) errors.availabilityConditions = "The full service duration must fit within the shared trip duration.";
    if (draft.hotel && Number(details.nights) !== projection.dates.durationDays - 1) {
      errors["detail-nights"] = "Quote the full stay, with one fewer night than the requested number of days.";
    }
    availability = { mode: "conditional", conditions: draft.availabilityConditions };
  }
  if (!draft.confirmed) errors.confirmed = "Confirm the offered service, quantity and date conditions.";
  if (!draft.terms) errors.terms = `Enter ${quotationConditionsLabel(projection.category).toLowerCase()}.`;
  const unit = moneyToMinor(draft.unitPrice);
  const charge = draft.charge === "" ? 0 : moneyToMinor(draft.charge);
  if (!unit) errors.unitPrice = "Enter a positive NPR unit price with up to two decimal places.";
  if (charge === undefined) errors.charge = "Enter an NPR amount with up to two decimal places.";
  let hotel: HotelOffer | undefined;
  if (draft.hotel) {
    const { adults: rawAdults, children: rawChildren, tax, ...choices } = draft.hotel;
    const adults = hotelRoomOccupancy(rawAdults);
    const children = hotelRoomOccupancy(rawChildren);
    const taxMinor = tax === "" ? 0 : moneyToMinor(tax);
    if (projection.category !== "hotels-stays") errors.hotel = "Accommodation terms belong to a hotel service.";
    if (!adults) errors["hotel-adults"] = "Enter the maximum number of adults per room.";
    if (children === undefined) errors["hotel-children"] = "Enter the maximum number of children per room, or zero.";
    if (adults && children !== undefined && (adults > Number(details.occupancy) || children > Number(details.occupancy) ||
      draft.quantity * Number(details.occupancy) < projection.travellers || (guests && (
        adults * draft.quantity < guests.adults || children * draft.quantity < guests.children ||
        draft.quantity * Math.min(Number(details.occupancy), adults + children) < projection.travellers)))) {
      errors["detail-occupancy"] = "The offered rooms must cover the requested adults and children within the stated occupancy limits.";
    }
    if (Boolean(charge) !== (choices.feeType !== "No additional charge") || draft.chargeLabel) {
      errors.charge = "Choose an approved charge type and enter a positive amount, or choose no additional charge.";
    }
    if (taxMinor === undefined || Boolean(taxMinor) !== (choices.taxMode === "Charged separately")) {
      errors["hotel-tax"] = "Enter a positive mandatory tax amount only when tax is charged separately.";
    }
    const structured = hotelOfferSchema.safeParse({ ...choices, adults, children, rateMinor: unit, feeMinor: charge, taxMinor });
    if (structured.success) hotel = structured.data;
  } else if (draft.tour) {
    if (projection.category !== "tours-experiences" || draft.quantity !== projection.travellers || Number(details.capacity) < projection.travellers) {
      errors["detail-capacity"] = "Cover every requested traveller and the full participant quantity.";
    }
    if ((details.guide === "Included") === (draft.tour.qualification === "No guide")) {
      errors["tour-qualification"] = "Choose a guide qualification that matches the guide inclusion.";
    }
    if (Boolean(charge) !== (draft.tour.feeType !== "No additional charge") || draft.chargeLabel) {
      errors.charge = "Choose a fee type and amount with an explicit unit, or choose no additional charge.";
    }
    if ((draft.tour.feeType === "Entry fee" && draft.tour.entry !== "Excluded") ||
        (draft.tour.feeType === "Permit fee" && draft.tour.permit !== "Excluded")) {
      errors.charge = "Only itemize an entry or permit fee excluded from the base price.";
    }
  } else if (Boolean(charge) !== Boolean(draft.chargeLabel)) errors.chargeLabel = "Name the charge only when you add a positive amount.";
  const price = quotationDraftPrice(draft);
  if (unit && charge !== undefined && !price && !Object.keys(errors).length) errors.unitPrice = "The quotation total must be at most NPR 1,000,000,000.";
  if (Object.keys(errors).length || !price) return { errors } as const;

  const offer: QuotationOffer = { details, availability, chargeLabel: draft.chargeLabel, inclusions: draft.inclusions, exclusions: draft.exclusions, terms: draft.terms,
    ...(hotel ? { hotel } : {}), ...(draft.tour ? { tour: draft.tour } : {}) };
  return { offer, price } as const;
}

export function reviseQuotation(projection: OpportunityProjection, offer: QuotationOffer, price: QuotationPrice): QuotationDraft {
  const draft = { ...emptyQuotation(projection), details: Object.fromEntries(Object.entries(offer.details).map(([key, value]) => [key, String(value)])),
    serviceDate: offer.availability.mode === "dated" ? offer.availability.start : "", availabilityConditions: offer.availability.mode === "conditional" ? offer.availability.conditions : "",
    unitPrice: minorToMoney(price.unitPriceMinor), charge: price.chargeMinor ? minorToMoney(price.chargeMinor) : "", chargeLabel: offer.chargeLabel,
    inclusions: offer.inclusions, exclusions: offer.exclusions, terms: offer.terms };
  if (offer.tour) return { ...draft, tour: offer.tour, charge: price.chargeMinor ? minorToMoney(price.chargeMinor / (offer.tour.feeUnit === "Per person" ? price.quantity : 1)) : "" };
  if (!offer.hotel) return draft;
  const { rateMinor, feeMinor, taxMinor, adults, children, ...choices } = offer.hotel;
  return { ...draft, unitPrice: minorToMoney(rateMinor), charge: feeMinor ? minorToMoney(feeMinor) : "",
    hotel: { ...choices, adults: String(adults), children: String(children), tax: taxMinor ? minorToMoney(taxMinor) : "" } };
}
