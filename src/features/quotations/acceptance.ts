import type { OpportunityProjection } from "@/features/opportunities/contract";
import type { CustomerQuotation } from "@/features/quotations/customer-comparison";
import { requestsPath } from "@/features/travel-requests/planning";
import { daysBetween } from "@/features/travel-requests/service-schedule";

export const tripReviewPath = (request: string) => `${requestsPath}/${request}/review`;
export const availabilityDecisions = ["confirmed", "declined", "revision_required"] as const;
export type AvailabilityDecision = typeof availabilityDecisions[number];
export const choiceStatuses = {
  chosen: "Offer chosen",
  awaiting: "Awaiting availability confirmation",
  ready: "Ready for acceptance",
  accepted: "Accepted · payment not available",
  expired: "Offer expired",
  cancelled: "Selection cancelled",
  superseded: "Offer superseded",
  unavailable: "Offer unavailable",
  declined: "Provider declined availability",
  revision_required: "Provider needs to revise the offer",
} as const;
export type ChoiceStatus = keyof typeof choiceStatuses;

export type ServiceDateRange = { start: string; end: string };
export type ChosenOffer = {
  id: string;
  category: OpportunityProjection["category"];
  quotation: CustomerQuotation;
  scope: OpportunityProjection;
  dates: ServiceDateRange | null;
  status: ChoiceStatus;
  acceptedAt: Date | null;
  historical: boolean;
};

export function confirmationSpan(scope: OpportunityProjection, quotation: CustomerQuotation) {
  if (quotation.offer.hotel) return Number(quotation.offer.details.nights);
  if (scope.category === "transport" || scope.category === "bus-rentals") return (scope.schedule?.durationDays ?? 1) - 1;
  return Math.max(0, Math.ceil(Number(quotation.offer.details.hours ?? 0) / 24) - 1);
}

export function confirmationDateIssue(dates: ServiceDateRange, scope: OpportunityProjection, quote: CustomerQuotation, today: string) {
  if (dates.start <= today || daysBetween(dates.start, dates.end) !== confirmationSpan(scope, quote)) {
    return "Choose future service dates that cover the full quoted duration.";
  }
  if (scope.dates.mode === "exact" && (dates.start < scope.dates.start || dates.end > (scope.dates.end ?? scope.dates.start))) {
    return "Choose dates within the requested service window.";
  }
}
