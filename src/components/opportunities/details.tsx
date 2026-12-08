import { categories } from "@/config/categories";
import { destinationOption, type DestinationId } from "@/config/destinations";
import { formatTransportDate } from "@/features/catalogue/transport/search";
import type { OpportunityCategory, OpportunityProjection } from "@/features/opportunities/contract";
import { serviceLocationLabels } from "@/features/geographic-matching/service-location";
import { serviceContracts } from "@/features/service-scope/contract";
import { BusinessDetails, nepalDate } from "@/components/supplier-onboarding/application-summary";

export const opportunityCategoryName = (id: OpportunityCategory) => categories.find(({ id: category }) => category === id)?.name ?? id;

export function OpportunityTime({ date }: { date: Date }) {
  return <time dateTime={date.toISOString()}>{nepalDate.format(date)} NPT</time>;
}

export function travelWindow(dates: OpportunityProjection["dates"]) {
  return dates.mode === "exact"
    ? [`${dates.end ? "" : "From "}${formatTransportDate(dates.start)}`, dates.end && dates.end !== dates.start ? formatTransportDate(dates.end) : null].filter(Boolean).join(" – ")
    : `Flexible, ${dates.durationDays} ${dates.durationDays === 1 ? "day" : "days"}`;
}

export function ProjectedService({ projection, compact, matchingLocation }: {
  projection: OpportunityProjection; compact?: boolean; matchingLocation?: DestinationId;
}) {
  const { category, quantity, destinations, travellers, dates, schedule } = projection;
  const stops = destinations.filter(id => id !== matchingLocation);
  return <BusinessDetails compact={compact} entries={[
    [serviceContracts[category].unit, String(quantity)],
    ...(matchingLocation ? [[serviceLocationLabels[category], destinationOption(matchingLocation).label] as const] : []),
    ...(stops.length ? [[matchingLocation ? "Other service stops" : stops.length === 1 ? "Service destination" : "Service destinations",
      stops.map(id => destinationOption(id).label).join(", ")] as const] : []),
    ["Travel window", travelWindow(dates)],
    ...(schedule?.time ? [["Pickup or meeting time", `${schedule.time} Nepal time`] as const] : []),
    ...(schedule?.hours ? [["Requested duration", `${schedule.hours} hours`] as const] : []),
    ...(schedule?.party ? [["Service party breakdown", `${schedule.party.adults} adults · ${schedule.party.children} ${schedule.party.children === 1 ? "child" : "children"}`] as const] : []),
    [schedule ? "Service party" : "Trip party", `${travellers} ${travellers === 1 ? "traveller" : "travellers"}`],
  ]} />;
}
