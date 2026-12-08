import type { OpportunityCategory, OpportunityProjection } from "@/features/opportunities/contract";
import { requestsPath } from "@/features/travel-requests/planning";
import type { QuotationOffer, QuotationPrice } from "./contract";

export const customerComparisonPath = (requestId: string) => `${requestsPath}/${requestId}/quotations`;
export const customerOfferPath = (requestId: string, id: string, version: number) => `${customerComparisonPath(requestId)}/${id}/${version}`;

export const comparisonTerms = {
  conditions: ["Exact dates must be confirmed before booking.", "Subject to reconfirmation when dates are selected."],
  chargeLabel: ["Parking fee"],
  inclusions: ["Driver and fuel included."],
  exclusions: ["Meals excluded.", "Parking excluded.", "Personal expenses excluded."],
  terms: ["Pickup time to be agreed.", "Advance scheduling required.", "Cancellation terms to be agreed before booking."],
} as const;

export const anonymousOfferPolicy = "anonymous-mobility-fixture-v1";
export const automaticOfferPolicy = "anonymous-mobility-automatic-v2";
export const hotelOfferPolicy = "anonymous-hotel-room-night-v1";
export const tourOfferPolicy = "anonymous-tour-fixture-v1";
export type AutomaticOfferPolicy = typeof automaticOfferPolicy | typeof hotelOfferPolicy | typeof tourOfferPolicy;
export const pilotOfferCategories = ["transport", "bus-rentals"] as const;

export function isPilotOfferCategory(category: string) {
  return pilotOfferCategories.some((pilot) => pilot === category);
}

export type CustomerQuotation = {
  id: string;
  version: number;
  label: string;
  destinations: OpportunityProjection["destinations"];
  price: QuotationPrice;
  offer: QuotationOffer;
  validUntil: Date;
  publishedAt?: Date;
  serviceTime?: string;
  participants?: number;
};

export type CustomerQuotationLine = {
  category: OpportunityCategory;
  quantity: number;
  quotations: CustomerQuotation[];
  hadPublishedOffer: boolean;
  selection: {
    change: number;
    status: "none" | "selected" | "revised" | "expired" | "unavailable";
    offer?: CustomerQuotation;
    updatedOfferId?: string;
  };
};

export type CustomerSelectionSummary = {
  budgetMinor: number | null;
  totalMinor: number;
  selected: { category: OpportunityCategory; offer: CustomerQuotation }[];
  remaining: OpportunityCategory[];
  needsReview: number;
};

export type CustomerComparisonStatus = "consent-required" | "closed" | "awaiting-match" | "matching";

export const comparisonStatusCopy: Record<CustomerComparisonStatus, { label: string; message: string }> = {
  "consent-required": { label: "Sharing consent required", message: "Share your travel requirements to start finding eligible providers." },
  closed: { label: "Comparison unavailable", message: "The supplier-sharing window for this submitted request is closed." },
  "awaiting-match": { label: "Awaiting matching", message: "There are no active matches for your request yet." },
  matching: { label: "Compare offers", message: "Current anonymous offers appear here when their terms can be shared safely." },
};
