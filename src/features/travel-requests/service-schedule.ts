import { z } from "zod";
import { isTransportDate, transportClock } from "@/features/catalogue/transport/search";
import { maxDuration, maxTravellers } from "./planning";

export const serviceDate = z.string().refine(isTransportDate, "Enter a valid date.");
export const serviceTime = z.string().regex(/^(?:[01]\d|2[0-3]):[0-5]\d$/, "Enter a valid time.");
export const serviceParty = z.strictObject({
  adults: z.number().int().min(1).max(maxTravellers),
  children: z.number().int().min(0).max(maxTravellers - 1),
}).refine(({ adults, children }) => adults + children <= maxTravellers, "Enter at most 200 participants.");
export const serviceDates = z.discriminatedUnion("mode", [
  z.strictObject({ mode: z.literal("exact"), start: serviceDate.or(z.literal("")), end: serviceDate.or(z.literal("")), time: serviceTime.or(z.literal("")).optional() }),
  z.strictObject({ mode: z.literal("flexible"), durationDays: z.number().int().min(1).max(maxDuration) }),
]);
export const serviceScheduleSchema = z.strictObject({
  dates: serviceDates.optional(),
  party: serviceParty.optional(),
  hours: z.number().int().min(1).max(12).optional(),
});
export type ServiceSchedule = z.infer<typeof serviceScheduleSchema>;

export function daysBetween(start: string, end: string) {
  return (Date.parse(end) - Date.parse(start)) / 86_400_000;
}

export function serviceScheduleIssue(category: string, schedule: ServiceSchedule, today = transportClock().date) {
  const { dates, hours } = schedule;
  if (hours && category !== "tours-experiences") return "Enter tour hours only for Tours & Experiences.";
  if (!dates) return;
  if (dates.mode === "flexible") {
    if (category === "hotels-stays" && dates.durationDays < 2) return "Enter at least two days for an overnight stay.";
    return;
  }
  if (!dates.start || dates.start <= today) return "Choose a future service date in Nepal.";
  if (dates.time && category === "hotels-stays") return "Use the hotel’s published check-in conditions.";
  const span = dates.end ? daysBetween(dates.start, dates.end) : 0;
  if (span < 0 || span >= maxDuration) return "Choose a service end date within 365 days of the start.";
  if (category === "hotels-stays" && span < 1) return "Choose a check-out date after check-in.";
  if (category === "tours-experiences" && span) return "Choose one service day for this tour.";
}
