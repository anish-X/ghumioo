import type { OpportunityCategory, OpportunityProjection } from "@/features/opportunities/contract";
import type { ServiceAttributes } from "@/features/service-scope/contract";

export const categoryMatching = {
  "hotels-stays": { alternate: "stay", capabilities: ["subtype", "facilities"], group: true },
  transport: { alternate: "pickup", capabilities: ["subtype", "route"], group: true },
  "self-drive-cars": { alternate: "pickup", capabilities: ["subtype", "transmission"], group: false },
  "bus-rentals": { alternate: "pickup", capabilities: ["subtype", "route"], group: true },
  "bike-scooter-rentals": { alternate: "pickup", capabilities: ["subtype", "transmission"], group: false },
  "tours-experiences": { alternate: "meeting", capabilities: ["subtype", "session"], group: true },
  adventure: { alternate: "launch", capabilities: ["subtype", "session", "level"], group: true, qualification: "qualified-adventure" },
  wildlife: { alternate: "park", capabilities: ["subtype", "session"], group: true, qualification: "approved-park-operator" },
  "attraction-tickets": { alternate: "venue", capabilities: ["subtype", "session"], group: false, qualification: "ticket-authority" },
  "club-tickets": { alternate: "venue", capabilities: ["subtype", "session"], group: false, qualification: "ticket-authority" },
  "mela-tickets": { alternate: "venue", capabilities: ["subtype", "session"], group: false, qualification: "ticket-authority" },
  "event-tickets": { alternate: "venue", capabilities: ["subtype", "session"], group: false, qualification: "ticket-authority" },
  "swimming-pools": { alternate: "venue", capabilities: ["subtype", "session"], group: false },
  "spa-wellness": { alternate: "venue", capabilities: ["subtype", "session"], group: false },
} satisfies Record<OpportunityCategory, { alternate: string; capabilities: string[]; group: boolean; qualification?: string }>;

export type OperatingScope = {
  localities: string[];
  unitCapacity: number | null;
  partyCapacity: number | null;
  capabilities: string[];
};

export function operatingScopeEligible(projection: OpportunityProjection, attributes: ServiceAttributes, scope: OperatingScope) {
  if (projection.destinations.some(place => !scope.localities.includes(place))) return false;
  if (scope.unitCapacity !== null && projection.quantity > scope.unitCapacity) return false;
  const policy = categoryMatching[projection.category];
  const requestedCapacity = typeof attributes.capacity === "number" ? attributes.capacity : 0;
  const passengers = policy.group ? projection.travellers : 0;
  if (scope.partyCapacity !== null && Math.max(passengers, requestedCapacity) > scope.partyCapacity) return false;
  if ("qualification" in policy && !scope.capabilities.includes(policy.qualification)) return false;
  if (policy.alternate === "pickup" && projection.destinations.length > 1) {
    const allowedLegs = scope.capabilities.filter(capability => capability.startsWith("leg:"));
    const places = projection.destinations;
    if (allowedLegs.length && places.slice(1).some((stop, index) => !allowedLegs.includes(`leg:${places[index]}:${stop}`))) return false;
  }
  return policy.capabilities.every(key => {
    const value = attributes[key];
    if (value === undefined || value === "Any time") return true;
    const values = Array.isArray(value) ? value : [value];
    return values.every(item => scope.capabilities.includes(`${key}:${item}`));
  });
}

/**
 * Selects the nearest eligible branch per organization, then orders
 * organizations nearest-first with deterministic organization/location tie-breaking.
 */
export function rankNearestOrganizationBranches<
  T extends { organizationId: string; locationId: string; distance: number },
>(branches: readonly T[]): T[] {
  const bestByOrg = new Map<string, T>();
  const sorted = [...branches].sort(
    (a, b) =>
      a.distance - b.distance ||
      a.organizationId.localeCompare(b.organizationId) ||
      a.locationId.localeCompare(b.locationId),
  );
  for (const branch of sorted) {
    if (!bestByOrg.has(branch.organizationId)) {
      bestByOrg.set(branch.organizationId, branch);
    }
  }
  return [...bestByOrg.values()].sort(
    (a, b) =>
      a.distance - b.distance ||
      a.organizationId.localeCompare(b.organizationId) ||
      a.locationId.localeCompare(b.locationId),
  );
}
