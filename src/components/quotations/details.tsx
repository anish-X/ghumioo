import { OpportunityTime } from "@/components/opportunities/details";
import { BusinessDetails } from "@/components/supplier-onboarding/application-summary";
import type { CategoryId } from "@/config/categories";
import { formatTransportDate } from "@/features/catalogue/transport/search";
import { quotationConditionsLabel, quotationFields, quotationMoney, quotationPriceUnit, type QuotationOffer, type QuotationPrice } from "@/features/quotations/contract";
import { serviceContracts } from "@/features/service-scope/contract";
import { QuotationTotals } from "./price";

export function hotelFacts(offer: QuotationOffer): [string,string][] {
  const { hotel, availability } = offer;
  if (!hotel) return [];
  return [["Property classification",hotel.classification],["Amenity",hotel.amenity],
    ["Adults per room",String(hotel.adults)],["Children per room",String(hotel.children)],
    ...(availability.mode === "dated" ? [["Check-in date",formatTransportDate(availability.start)],
      ["Check-out date",formatTransportDate(availability.end)]] as [string,string][] : []),
    ["Check-in and check-out times",hotel.schedule]];
}

export function tourFacts(offer: QuotationOffer): [string,string][] {
  const { tour } = offer;
  if (!tour) return [];
  const entry = tour.entry === "Excluded" && tour.feeType === "Entry fee" ? "Charged separately" : tour.entry;
  const permit = tour.permit === "Excluded" && tour.feeType === "Permit fee" ? "Charged separately" : tour.permit;
  return [["Itinerary",tour.itinerary],["Tour language",tour.language],["Guide qualification",tour.qualification],
    ["Transportation",tour.transportation],["Meals",tour.meals],["Entry tickets",entry],["Permits",permit],
    ["Accessibility",tour.accessibility],["Participant eligibility",tour.eligibility],["Weather conditions",tour.weather]];
}

export function OfferDetails({ category, offer, price, validUntil }: { category: CategoryId; offer: QuotationOffer; price: QuotationPrice; validUntil: Date }) {
  const { availability } = offer;
  const when = availability.mode === "conditional" ? availability.conditions : [formatTransportDate(availability.start),
    availability.start !== availability.end ? formatTransportDate(availability.end) : null].filter(Boolean).join(" – ");
  return <div className="space-y-4">
    <BusinessDetails entries={[
      [`${serviceContracts[category].unit} offered`, String(price.quantity)],
      ...quotationFields(category).map(({ key, label }) => [label, String(offer.details[key] ?? "")] as const),
      ...hotelFacts(offer),
      ...tourFacts(offer),
      [availability.mode === "conditional" ? "Conditional availability" : "Supplier-confirmed dates", when],
    ]} />
    <section className="space-y-2" aria-label="Pricing">
      <p className="text-label text-muted-foreground">{offer.hotel ? `${quotationMoney(offer.hotel.rateMinor)} per room per night` : `Unit price ${offer.tour?.basis.toLowerCase() ?? quotationPriceUnit(category)}.`}</p>
      <QuotationTotals price={price} chargeLabel={offer.chargeLabel} tour={offer.tour} hotel={offer.hotel && { ...offer.hotel, nights: Number(offer.details.nights) }} />
    </section>
    <BusinessDetails entries={[["Inclusions", offer.inclusions || "None stated"], ["Exclusions", offer.exclusions || "None stated"],
      [offer.hotel || offer.tour ? "Other material conditions" : quotationConditionsLabel(category), offer.terms],
      ...(offer.hotel || offer.tour ? [["Cancellation", (offer.hotel ?? offer.tour)!.cancellation]] as const : [])]} />
    <p className="text-label text-muted-foreground">Valid until <OpportunityTime date={validUntil} /></p>
  </div>;
}
