import { z } from "zod";
import { categories, type CategoryId } from "@/config/categories";
import { getDestination } from "@/config/destinations";
import { supplierTourContent, supplierTourDraft, supplierTourId, supplierTourSlug } from "./supplier-tour";

export const tourCategory = "tours-experiences" satisfies CategoryId;
export type OtherSupplierCategory = Exclude<CategoryId, typeof tourCategory>;
export const supplierCategoryId = z.enum(categories.map(({ id }) => id));

type Field =
  | { [Kind in "text" | "notes" | "time" | "destination"]: { key: string; label: string; kind: Kind } }["text" | "notes" | "time" | "destination"]
  | { key: string; label: string; kind: "number"; max: number; min: number }
  | { key: string; label: string; kind: "choice"; options: Readonly<Record<string, string>> };
type Template = { unit: "guest" | "ticket" | "room per night" | "vehicle per day" | "vehicle / one-way trip" |
  "charter trip" | "adult admission" | "participant"; dateLabel: string; fields: readonly Field[] };
const text = (key: string, label: string): Field => ({ key, label, kind: "text" });
const notes = (key: string, label: string): Field => ({ key, label, kind: "notes" });
const number = (key: string, label: string, max = 999, min = 1): Field => ({ key, label, kind: "number", min, max });
const time = (key: string, label: string): Field => ({ key, label, kind: "time" });
const destination = (key: string, label: string): Field => ({ key, label, kind: "destination" });
const choice = (key: string, label: string, options: Readonly<Record<string, string>>): Field => ({ key, label, kind: "choice", options });

const venue = text("venue", "Venue");
const venueTickets = [venue, text("admission", "Admission type"), time("start", "Session start time (Nepal time)"),
  number("quantity", "Tickets offered per session", 10_000), notes("entry", "Entry requirements")];
const rental = [text("model", "Vehicle model"), number("quantity", "Vehicles offered per date"),
  text("pickup", "Pickup point"), text("return", "Return point"), time("start", "Pickup time (Nepal time)"),
  time("end", "Return time (Nepal time)"), number("age", "Minimum driver age", 120, 16),
  choice("licence", "Accepted licence", { nepal: "Nepal licence", other: "International licence", both: "Nepal or international licence" }),
  number("deposit", "Deposit in NPR", 1_000_000, 0), notes("rentalTerms", "Insurance, mileage and rental terms")];
const rides = [destination("origin", "Pickup destination"), text("pickup", "Meeting point"), text("dropoff", "Drop-off point"),
  time("start", "Departure time (Nepal time)"), number("capacity", "Passenger capacity"), number("bags", "Luggage capacity", 250, 0),
  number("duration", "Duration in minutes", 10080), notes("route", "Route and pickup terms")];
const outdoor = [text("meeting", "Meeting point"), time("start", "Departure time (Nepal time)"),
  number("capacity", "Maximum group size"), number("duration", "Duration in minutes", 10080),
  notes("itinerary", "Itinerary"), notes("inclusions", "What’s included"), notes("exclusions", "What’s excluded"), notes("eligibility", "Participant eligibility"),
  notes("safety", "Safety information")];

export const supplierListingTemplates = {
  "attraction-tickets": { unit: "ticket", dateLabel: "Admission dates", fields: venueTickets },
  "hotels-stays": { unit: "room per night", dateLabel: "Available nights", fields: [
    text("property", "Property name"), choice("propertyType", "Property type", { hotel: "Hotel", heritage: "Heritage stay", guesthouse: "Guesthouse" }),
    choice("roomType", "Room type", { "double-room": "Double room", "twin-room": "Twin room", "family-room": "Family room", other: "Other room type" }),
    text("beds", "Beds and room features"), number("rooms", "Rooms offered per night", 1000),
    number("occupancy", "Maximum guests per room", 30), time("start", "Check-in from (Nepal time)"),
    time("end", "Check-out by (Nepal time)"), choice("meals", "Meals", { breakfast: "Breakfast included", none: "Room only" }),
    notes("cancellation", "Cancellation and stay terms"),
  ] },
  transport: { unit: "vehicle / one-way trip", dateLabel: "Departure dates", fields: [
    ...rides, text("vehicle", "Vehicle type"), notes("terms", "Transfer conditions"),
  ] },
  "self-drive-cars": { unit: "vehicle per day", dateLabel: "Available rental dates", fields: [
    ...rental, number("capacity", "Vehicle seats", 30), choice("transmission", "Transmission", { manual: "Manual", automatic: "Automatic" }),
  ] },
  "bus-rentals": { unit: "charter trip", dateLabel: "Charter dates", fields: [
    ...rides, text("vehicle", "Bus or coach type"), notes("stops", "Stops and charter terms"),
  ] },
  "club-tickets": { unit: "ticket", dateLabel: "Session dates", fields: [
    ...venueTickets, number("age", "Minimum age", 120, 0), text("dress", "Dress code"),
  ] },
  "mela-tickets": { unit: "ticket", dateLabel: "Mela dates", fields: [
    ...venueTickets, text("fair", "Fair and edition"),
  ] },
  "event-tickets": { unit: "ticket", dateLabel: "Event dates", fields: [
    ...venueTickets, text("event", "Event and seating section"),
  ] },
  "swimming-pools": { unit: "participant", dateLabel: "Pool session dates", fields: [
    venue, text("pass", "Pass type"), time("start", "Session starts (Nepal time)"), time("end", "Session ends (Nepal time)"),
    number("capacity", "Admissions offered per session"), notes("facilities", "Pool facilities"), notes("rules", "Access and safety rules"),
  ] },
  "spa-wellness": { unit: "participant", dateLabel: "Appointment dates", fields: [
    venue, text("service", "Treatment or service"), time("start", "Appointment time (Nepal time)"),
    number("duration", "Session duration in minutes", 10080), number("capacity", "Participants per session"),
    notes("inclusions", "Treatment inclusions"), notes("restrictions", "Eligibility and restrictions"),
  ] },
  adventure: { unit: "guest", dateLabel: "Departure dates", fields: [
    ...outdoor, text("activity", "Adventure activity"), notes("equipment", "Equipment and guide support"),
  ] },
  wildlife: { unit: "guest", dateLabel: "Safari or outing dates", fields: [
    ...outdoor, text("park", "Park or reserve"), notes("permits", "Permits and park rules"),
  ] },
  "bike-scooter-rentals": { unit: "vehicle per day", dateLabel: "Available rental dates", fields: [
    ...rental, text("engine", "Engine capacity and vehicle class"), notes("gear", "Helmet and safety equipment"),
  ] },
} satisfies Record<OtherSupplierCategory, Template>;

const safeText = (limit: number) => z.string().trim().min(1).max(limit)
  .refine(value => !Array.from(value).some(char => char.charCodeAt(0) < 32 && !"\t\r\n".includes(char)));
const place = z.string().refine(value => Boolean(getDestination(value)));
const listingPhoto = z.strictObject({
  src: z.string().regex(/^\/images\/(?:supplier-listings|supplier-tours)\/[a-z0-9][a-z0-9-]{0,79}\.(?:webp|jpg|png)$/),
  alt: safeText(160),
});
const extras = {
  description: safeText(800),
  priceNpr: z.number().int().min(1).max(1_000_000),
  dates: z.array(z.iso.date()).min(1).max(24).refine(dates => new Set(dates).size === dates.length),
  photos: z.tuple([listingPhoto]).rest(listingPhoto).refine(photos =>
    photos.length <= 3 && new Set(photos.map(({ src }) => src)).size === photos.length),
};
const basic = { title: safeText(120), destination: place };
const integerInput = z.string().regex(/^\d{1,7}$/).transform(Number);
const otherDraft = z.strictObject({
  ...basic, description: extras.description.optional(), priceNpr: integerInput.pipe(extras.priceNpr).optional(),
  dates: extras.dates.optional(), photos: extras.photos.optional(),
  details: z.record(z.string(), z.union([z.string(), z.number()])),
});
const otherContent = z.strictObject({
  ...basic, ...extras, details: z.record(z.string(), z.union([z.string(), z.number()])),
});

export type OtherSupplierContent = z.output<typeof otherContent>;

function serviceFields(category: OtherSupplierCategory, draft: boolean) {
  return z.strictObject(Object.fromEntries(supplierListingTemplates[category].fields.map(field => {
    let schema: z.ZodType;
    switch (field.kind) {
      case "number": {
        const bounded = z.number().int().min(field.min).max(field.max);
        schema = draft ? integerInput.pipe(bounded) : bounded;
        break;
      }
      case "choice": schema = z.string().refine(value => Object.hasOwn(field.options, value)); break;
      case "time": schema = z.string().regex(/^(?:[01]\d|2[0-3]):[0-5]\d$/); break;
      case "destination": schema = place; break;
      default: schema = safeText(field.kind === "notes" ? 1800 : 240);
    }
    return [field.key, draft ? schema.optional() : schema];
  })));
}

export function otherSupplierDraft(category: OtherSupplierCategory) {
  const fields = serviceFields(category, true);
  return otherDraft.transform((value, context) => {
    const details = fields.safeParse(value.details);
    if (!details.success) {
      context.addIssue({ code: "custom", message: "Check the category-specific fields." });
      return z.NEVER;
    }
    return { ...value, details: details.data as OtherSupplierContent["details"] };
  });
}

export function otherSupplierPublication(category: OtherSupplierCategory) {
  const fields = serviceFields(category, false);
  return otherContent.refine(({ destination: end, details }) =>
    fields.safeParse(details).success && details.origin !== end &&
    (category !== "swimming-pools" || String(details.start) < String(details.end)));
}

export function supplierDraftSchema(category: CategoryId) {
  return category === tourCategory ? supplierTourDraft : otherSupplierDraft(category);
}

export function supplierPublicationSchema(category: CategoryId) {
  return category === tourCategory ? supplierTourContent : otherSupplierPublication(category);
}

export function supplierCatalogueIdentity(category: CategoryId, id: string, title: string) {
  return { id: category === tourCategory ? supplierTourId(id) : `supplier-listing-${id}`,
    slug: category === tourCategory ? supplierTourSlug(title) : title.toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/^-|-$/g, "") || "listing" };
}
