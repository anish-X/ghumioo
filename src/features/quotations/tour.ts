import { z } from "zod";

export const tourStandardTerms = "Standard tour conditions.";
export const tourReconfirmation = "Reconfirm the date and guide availability before booking.";
export const tourItineraries = ["Guided sightseeing with local stops", "Guided walk in the meeting area", "Guided cultural visits", "Guided food stops"] as const;
export const tourPriceBases = ["Per person", "Per group", "Per tour"] as const;
export const tourLanguages = ["English", "Nepali", "Hindi"] as const;
export const tourQualifications = ["No guide", "Local guide", "Licensed guide"] as const;
export const tourAccess = ["Walking and steps expected", "Step-free route", "Accessibility requires confirmation"] as const;
export const tourEligibility = ["Adults and accompanied children", "Adults only"] as const;
export const tourWeather = ["Subject to safe weather", "Indoor itinerary"] as const;
export const tourCancellation = ["Free cancellation until 24 hours before the tour", "Non-refundable"] as const;
export const tourMeals = ["No meal included", "Meal included"] as const;
export const tourResources = ["Included", "Excluded", "Not required"] as const;
export const tourFeeTypes = ["No additional charge", "Entry fee", "Permit fee"] as const;
export const tourFeeUnits = ["Per person", "Per tour"] as const;

export const tourSchema = z.strictObject({
  itinerary: z.enum(tourItineraries),
  basis: z.enum(tourPriceBases),
  language: z.enum(tourLanguages),
  qualification: z.enum(tourQualifications),
  transportation: z.enum(["Included","Excluded"]),
  meals: z.enum(tourMeals),
  entry: z.enum(tourResources),
  permit: z.enum(tourResources),
  accessibility: z.enum(tourAccess),
  eligibility: z.enum(tourEligibility),
  weather: z.enum(tourWeather),
  cancellation: z.enum(tourCancellation),
  feeType: z.enum(tourFeeTypes),
  feeUnit: z.enum(tourFeeUnits),
});

export type TourTerms = z.infer<typeof tourSchema>;

export const initialTourTerms: TourTerms = {
  itinerary: tourItineraries[0], basis: "Per person", language: "English", qualification: "Local guide",
  transportation: "Excluded", meals: "No meal included", entry: "Not required", permit: "Not required",
  accessibility: tourAccess[0], eligibility: tourEligibility[0], weather: tourWeather[0],
  cancellation: tourCancellation[0], feeType: "No additional charge", feeUnit: "Per tour",
};

export function tourBillingUnits(tour: TourTerms | undefined, quantity: number) {
  return tour && tour.basis !== "Per person" ? 1 : quantity;
}
