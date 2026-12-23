import { z } from "zod";
import { categories, isMobilityCategory } from "@/config/categories";
import { destinations, getDestination, type DestinationId } from "@/config/destinations";
import { serviceParty, serviceTime } from "@/features/travel-requests/service-schedule";
import { isTransportDate } from "@/features/catalogue/transport/search";
import { supplierPath } from "@/features/supplier-onboarding/application";

export const matchingPath = "/operations/foundation/opportunities";
export const opportunitiesPath = (organizationId: string) => `${supplierPath(organizationId)}/requests/customer`;

// This version identifies the exact test notice, field projection and access policy.
export const testOpportunityPolicy = "travel-opportunity-test-v1";
export const serviceOpportunityPolicy = "travel-opportunity-service-v2";
export const packageOpportunityPolicy = "travel-opportunity-package-v1";
export const opportunityPolicies = [testOpportunityPolicy, serviceOpportunityPolicy] as const;
export const opportunityConsentPolicies = [...opportunityPolicies, packageOpportunityPolicy] as const;
export const testConsentNotice = "I agree to share each matched service’s category, quantity, general destinations, trip dates or duration, and total party size with eligible test supplier organizations. This applies only to this submitted revision.";
export const serviceConsentNotice = "I agree to share each matched service’s category, quantity, general service locations, service dates or duration, any requested pickup or meeting time, and service party size with eligible demo suppliers within 50 km of that service’s verified matching location. For hotels and tours, this includes an adult and child count when entered for that service. This applies only to this submitted revision.";
export const replacementSharingConfirmation = "confirm-sharing-after-withdrawal-v1";
export const hostedToursSharingConsent = "hosted-tours-sharing-v1";
export const hostedToursConsentNotice = "I agree to share the general trip start and destinations, selected services, quantities, structured requirements, schedules and party sizes for this revision with one qualified provider within 50 km of the verified trip start for the complete itinerary. This inquiry stays private while matching is closed.";
export const packageConsentNotice = "I agree to share the trip’s general starting location and destinations, all selected services, quantities, structured requirements, schedules and party sizes with qualified test providers within 50 km of the verified starting location. One provider is responsible for the entire request. This applies only to this submitted revision.";

export const opportunityCategory = z.enum(categories.map(({ id }) => id));
const canonicalDestination = z.enum(destinations.map(({ id }) => id));
const date = z.string().refine(isTransportDate);
export const projectionSchema = z.strictObject({
  category: opportunityCategory,
  quantity: z.number().int().min(1).max(200),
  destinations: z.array(canonicalDestination).min(1).max(5),
  travellers: z.number().int().min(1).max(200),
  schedule: z.strictObject({ dated: z.literal(true).optional(), party: serviceParty.optional(), time: serviceTime.optional(),
    hours: z.number().int().min(1).max(24).optional(), durationDays: z.number().int().min(1).max(365).optional() }).optional(),
  dates: z.discriminatedUnion("mode", [
    z.strictObject({ mode: z.literal("exact"), start: date, end: date.nullable() }),
    z.strictObject({ mode: z.literal("flexible"), durationDays: z.number().int().min(1).max(365) }),
  ]),
});
export type OpportunityProjection = z.infer<typeof projectionSchema>;
export type OpportunityCategory = OpportunityProjection["category"];

export const matchingReasons = {
  category_outside_approved_scope: "The approval does not cover this service category.",
  organization_inactive: "The supplier organization is suspended.",
  authorized_member_required: "The organization needs an active, verified owner or administrator.",
  verification_required: "The business needs verified status.",
  commercial_eligibility_required: "The business needs commercial eligibility.",
  structured_coverage_required: "The approved service needs its own structured destination coverage.",
  request_geography_unresolved: "This service needs an unambiguous canonical location.",
  destination_outside_coverage: "The approved service does not cover every requested location.",
  quantity_exceeds_declared_capacity: "The requested quantity exceeds the supplier’s declared rooms or fleet size.",
  projection_unavailable: "The submitted line cannot be represented by the current projection.",
  request_unavailable: "This revision is closed, superseded or outside the intake window.",
  consent_required: "Current consent is required for this submitted revision.",
} as const;

const requestedPlaces = z.array(z.strictObject({ known: z.string(), custom: z.string() })).max(4);

export function serviceDestinations(
  category: OpportunityCategory, linePlaces: unknown, primary: string | null, start: string | null, singleDestination: boolean,
): DestinationId[] {
  const explicit = linePlaces === null ? [] : requestedPlaces.safeParse(linePlaces).data;
  if (!explicit) return [];
  if (explicit.length) {
    const selected = explicit.map(({ known, custom }) => !custom ? getDestination(known)?.id : undefined);
    return selected.every((id) => id !== undefined) ? [...new Set(selected)] : [];
  }
  const definition = categories.find(({ id }) => id === category)!;
  if (!primary || !singleDestination || (isMobilityCategory(definition) && start !== primary)) return [];
  const place = getDestination(primary);
  return place ? [place.id] : [];
}

const declaredResource: Partial<Record<OpportunityCategory, "rooms" | "fleet">> = {
  "hotels-stays": "rooms",
  "bus-rentals": "fleet",
  "self-drive-cars": "fleet",
  "bike-scooter-rentals": "fleet",
};
const declaredCount = z.number().int().positive().max(100_000);
const operatingProfiles = z.array(z.object({
  category: opportunityCategory,
  destinations: z.array(canonicalDestination).max(destinations.length),
  attributes: z.record(z.string(), z.unknown()).optional(),
})).max(categories.length);

function categoryProfile(profiles: unknown, category: OpportunityCategory) {
  const matches = operatingProfiles.safeParse(profiles).data?.filter((profile) => profile.category === category);
  return matches?.length === 1 ? matches[0] : undefined;
}

export function declaredUnitCapacity(profiles: unknown, category: OpportunityCategory) {
  const resource = declaredResource[category];
  return resource ? declaredCount.safeParse(categoryProfile(profiles, category)?.attributes?.[resource]).data : undefined;
}

export function evaluateSupplier(
  supplier: {
    approvedCategory: boolean; active: boolean; verified: boolean; commerciallyEligible: boolean; profiles: unknown;
    hasAuthorizedRecipient?: boolean;
  },
  category: OpportunityCategory,
  places: readonly DestinationId[],
  requestedQuantity?: number,
) {
  const reasons: (keyof typeof matchingReasons)[] = [];
  if (!supplier.approvedCategory) reasons.push("category_outside_approved_scope");
  if (!supplier.active) reasons.push("organization_inactive");
  if (supplier.hasAuthorizedRecipient === false) reasons.push("authorized_member_required");
  if (!supplier.verified) reasons.push("verification_required");
  if (!supplier.commerciallyEligible) reasons.push("commercial_eligibility_required");

  const coverage = categoryProfile(supplier.profiles, category)?.destinations ?? [];
  if (!coverage.length) reasons.push("structured_coverage_required");
  if (!places.length) reasons.push("request_geography_unresolved");
  if (coverage.length && places.some((place) => !coverage.includes(place))) reasons.push("destination_outside_coverage");
  const capacity = declaredUnitCapacity(supplier.profiles, category);
  if (capacity !== undefined && requestedQuantity !== undefined && requestedQuantity > capacity) {
    reasons.push("quantity_exceeds_declared_capacity");
  }
  return { candidate: supplier.approvedCategory, eligible: reasons.length === 0, reasons };
}
