import "server-only";
import type { OpportunityProjection } from "@/features/opportunities/contract";
import { comparisonTerms, isPilotOfferCategory } from "@/features/quotations/customer-comparison";
import { offerSchema, quotationFields, reviseQuotation, validateQuotation, type QuotationPrice } from "@/features/quotations/contract";
import { tourBillingUnits, tourItineraries, tourReconfirmation, tourStandardTerms } from "@/features/quotations/tour";
import type { ServiceAttributes } from "@/features/service-scope/contract";
import { hotelCancellation, hotelExclusions, hotelInclusions, hotelReconfirmation, hotelSchedules, hotelStandardTerms, type HotelGuests } from "@/features/quotations/hotel";

export type TourDisclosureContext = { locality: string; children: number; requirements?: ServiceAttributes };
export type HotelDisclosureContext = { locality: string; guests: HotelGuests };

export function anonymousTerms(projection: OpportunityProjection, value: unknown, price: QuotationPrice, today: string, hotelScope?: HotelDisclosureContext, tourScope?: TourDisclosureContext) {
  return evaluateAnonymousTerms(projection, value, price, today, hotelScope, tourScope).offer;
}

export function evaluateAnonymousTerms(projection: OpportunityProjection, value: unknown, price: QuotationPrice, today: string, hotelScope?: HotelDisclosureContext, tourScope?: TourDisclosureContext) {
  if (projection.category === "tours-experiences" && tourScope) {
    const raw = offerSchema.safeParse(value).data;
    const tour = raw?.tour;
    const itineraries: Record<string, string> = {
      "Guided sightseeing": tourItineraries[0], "Walking tour": tourItineraries[1],
      "Cultural tour": tourItineraries[2], "Food experience": tourItineraries[3],
    };
    if (!raw || !tour || raw.hotel || projection.destinations.length !== 1 || projection.destinations[0] !== tourScope.locality ||
        raw.terms !== tourStandardTerms || raw.inclusions || raw.exclusions || raw.chargeLabel ||
        itineraries[String(raw.details.subtype)] !== tour.itinerary || Number(raw.details.hours) > 12 ||
        tour.accessibility === "Accessibility requires confirmation" || tour.qualification === "Licensed guide" ||
        (tour.entry === "Excluded" && tour.feeType !== "Entry fee") || (tour.permit === "Excluded" && tour.feeType !== "Permit fee") ||
        (raw.availability.mode === "conditional" && raw.availability.conditions !== tourReconfirmation)) {
      return { reason: "unsupported_terms" } as const;
    }
    const requirements = tourScope.requirements;
    if ((tourScope.children && tour.eligibility === "Adults only") ||
        (requirements?.subtype && requirements.subtype !== raw.details.subtype) ||
        (requirements?.languages && requirements.languages !== tour.language) ||
        (requirements?.group && requirements.group !== raw.details.group) ||
        (requirements?.accessibility && requirements.accessibility !== tour.accessibility) ||
        (requirements?.hours && requirements.hours !== raw.details.hours)) return { reason: "inconsistent_terms" } as const;
    const checked = validateQuotation(projection, { ...reviseQuotation(projection, raw, price), confirmed: true }, today);
    if (!checked.offer || !checked.price || Object.keys(raw.details).length !== quotationFields(projection.category).length ||
        price.quantity !== projection.quantity || price.unitPriceMinor !== checked.price.unitPriceMinor ||
        price.chargeMinor !== checked.price.chargeMinor || price.totalMinor !== checked.price.totalMinor ||
        price.subtotalMinor !== price.unitPriceMinor * tourBillingUnits(tour, projection.quantity) ||
        (raw.availability.mode === "dated" && (checked.offer.availability.mode !== "dated" || raw.availability.end !== checked.offer.availability.end))) {
      return { reason: "inconsistent_terms" } as const;
    }
    return { offer: checked.offer } as const;
  }
  if (projection.category === "hotels-stays" && hotelScope) {
    const raw = offerSchema.safeParse(value).data;
    const hotel = raw?.hotel;
    if (!raw || !hotel) return { reason: "unsupported_terms" } as const;
    if (projection.destinations.length !== 1 || projection.destinations[0] !== hotelScope.locality ||
        hotel.classification !== "Hotel" || !["Single", "Double", "Twin"].includes(String(raw.details.room)) ||
        !["Room only", "Breakfast"].includes(String(raw.details.meals)) || !["None stated", "Wi-Fi", "Hot water"].includes(hotel.amenity) ||
        hotel.schedule !== hotelSchedules[0] || !hotelCancellation.slice(0, 2).includes(hotel.cancellation) ||
        raw.terms !== hotelStandardTerms || raw.chargeLabel || !hotelInclusions.some(term => term === raw.inclusions) ||
        !hotelExclusions.some(term => term === raw.exclusions) || (raw.availability.mode === "conditional" && raw.availability.conditions !== hotelReconfirmation)) {
      return { reason: "unsupported_terms" } as const;
    }
    const checked = validateQuotation(projection, { ...reviseQuotation(projection, raw, price), confirmed: true }, today, hotelScope.guests);
    if (!checked.offer || !checked.price || Object.keys(raw.details).length !== quotationFields(projection.category).length ||
        price.unitPriceMinor !== checked.price.unitPriceMinor || price.chargeMinor !== checked.price.chargeMinor ||
        price.totalMinor !== checked.price.totalMinor || Number(raw.details.occupancy) > 4 ||
        (raw.availability.mode === "dated" && (checked.offer.availability.mode !== "dated" || raw.availability.end !== checked.offer.availability.end))) {
      return { reason: "inconsistent_terms" } as const;
    }
    return { offer: checked.offer } as const;
  }
  if (!isPilotOfferCategory(projection.category)) return { reason: "category_unavailable" } as const;
  const raw = offerSchema.safeParse(value).data;
  if (!raw || raw.hotel || raw.tour || price.quantity !== projection.quantity) return { reason: "inconsistent_terms" } as const;

  const allowed = (field: keyof typeof comparisonTerms, text: string) =>
    (comparisonTerms[field] as readonly string[]).includes(text);
  // A material clause we cannot safely reproduce holds the whole version.
  if (!allowed("terms", raw.terms) ||
      (raw.chargeLabel && !allowed("chargeLabel", raw.chargeLabel)) ||
      (raw.inclusions && !allowed("inclusions", raw.inclusions)) ||
      (raw.exclusions && !allowed("exclusions", raw.exclusions)) ||
      (raw.availability.mode === "conditional" && !allowed("conditions", raw.availability.conditions))) return { reason: "unsupported_terms" } as const;

  const fields = quotationFields(projection.category);
  if (Object.keys(raw.details).length !== fields.length) return { reason: "inconsistent_terms" } as const;
  const draft = reviseQuotation(projection, raw, price);
  const { offer } = validateQuotation(projection, { ...draft, confirmed: true }, today);
  if (!offer || offer.availability.mode !== raw.availability.mode ||
      (offer.availability.mode === "dated" && raw.availability.mode === "dated" && offer.availability.end !== raw.availability.end) ||
      Number(offer.details.seats) * price.quantity < projection.travellers ||
      (offer.inclusions === "Driver and fuel included." && (offer.details.driver !== "Included" || offer.details.fuel !== "Included"))) {
    return { reason: "inconsistent_terms" } as const;
  }
  return { offer } as const;
}
