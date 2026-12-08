import "server-only";
import { readCharterQuotation } from "@/features/catalogue/charters/quotation";
import type { TransportSearchParams } from "@/features/catalogue/transport/search";
import { blankDraft, blankService } from "@/features/travel-requests/draft";
import { budgetToMinor, readPublicPlan } from "@/features/travel-requests/planning";
import { charterPlaces, charterServices } from "@/server/listings/charters";

export function planningSeed(search: TransportSearchParams) {
  const draft = blankDraft();
  const charter = readCharterQuotation(search, charterPlaces, charterServices);
  if (charter) {
    draft.destination = { known: charter.destination, custom: "" };
    draft.startingLocation = { known: charter.origin, custom: "" };
    draft.adults = charter.passengers;
    draft.luggage = charter.bags;
    draft.departure = charter.fromDate;
    draft.departureTime = charter.fromTime;
    draft.dateMode = charter.fromDate ? "exact" : "flexible";
    draft.vehicle = charter.vehicle ?? "";
    draft.routeType = charter.itinerary ?? "";
    draft.duration = charter.itinerary === "multi-day" ? null : 1;
    draft.services = [{ ...blankService("bus-rentals"), matchingLocation:{known:charter.origin, custom:""},
      locations:[{known:charter.destination, custom:""}] }];
    return { draft, source: "bus-rentals" as const, sourceListingId: charter.sourceListingId };
  }

  const plan = readPublicPlan(search);
  draft.destination.known = plan.destination ?? "";
  draft.adults = plan.passengers ?? draft.adults;
  draft.departure = plan.fromDate ?? "";
  draft.dateMode = plan.fromDate ? "exact" : "flexible";
  draft.duration = plan.duration ?? null;
  draft.budgetMinor = budgetToMinor(plan.budget ?? "") ?? null;
  if (plan.service) draft.services = [{ ...blankService(plan.service), ...(plan.service === "tours-experiences" ? {quantity:draft.adults} : {}) }];
  return { draft, source: "planner" as const, sourceListingId: undefined };
}
