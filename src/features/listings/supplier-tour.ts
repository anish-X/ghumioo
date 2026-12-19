import { z } from "zod";
import { getDestination } from "@/config/destinations";

const text = (max: number) => z.string().trim().min(1).max(max)
  .refine(value => !Array.from(value).some(character => {
    const code = character.charCodeAt(0);
    return code < 32 && !"\t\r\n".includes(character);
  }));
const photo = z.strictObject({
  src: z.string().regex(/^\/images\/supplier-tours\/[a-z0-9][a-z0-9-]{0,79}\.(?:webp|jpg|png)$/),
  alt: text(160),
});
const details = {
  description: text(800),
  exclusions: text(900),
  priceNpr: z.number().int().min(1).max(1_000_000),
  activity: z.enum(["heritage", "scenic", "village", "day-trip"]),
  dates: z.array(z.iso.date()).min(1).max(24).refine(values => new Set(values).size === values.length),
  photos: z.tuple([photo]).rest(photo)
    .refine(values => values.length <= 3 && new Set(values.map(({ src }) => src)).size === values.length),
};
const basics = {
  title: text(120),
  destination: z.string().max(45).refine(value => Boolean(getDestination(value))),
  meetingPoint: text(300),
  itinerary: text(2400),
  inclusions: text(900),
};

const positiveInteger = z.string().regex(/^[1-9]\d{0,6}$/).transform(Number);
export const supplierTourDraft = z.strictObject({
  ...basics,
  durationMinutes: positiveInteger.pipe(z.number().int().max(10080)),
  maxGuests: positiveInteger.pipe(z.number().int().max(999)),
  description: details.description.optional(),
  exclusions: details.exclusions.optional(),
  priceNpr: positiveInteger.pipe(details.priceNpr).optional(),
  activity: details.activity.optional(),
  dates: details.dates.optional(),
  photos: details.photos.optional(),
});

export const supplierTourContent = z.strictObject({
  ...basics, ...details,
  durationMinutes: z.number().int().min(1).max(10080),
  maxGuests: z.number().int().min(1).max(999),
});

export type SupplierTourContent = z.output<typeof supplierTourContent>;
export const supplierTourId = (id: string) => `supplier-tour-${id}`;
export const supplierTourSlug = (title: string) => title.toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/^-|-$/g, "") || "tour";

const nepalDate = new Intl.DateTimeFormat("sv-SE", { timeZone: "Asia/Kathmandu" });
export function supplierCatalogueToday() {
  return nepalDate.format(new Date());
}

export function upcomingTourDates(dates: readonly string[]) {
  const today = supplierCatalogueToday();
  return dates.filter(date => date >= today).sort();
}
