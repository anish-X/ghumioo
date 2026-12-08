import { serviceLocationLabels } from "@/features/geographic-matching/service-location";
import type { ReactNode } from "react";
import { categories } from "@/config/categories";
import { formatTransportDate } from "@/features/catalogue/transport/search";
import { serviceContracts, serviceFields } from "@/features/service-scope/contract";
import { allocatedBudget, placeLabel, tripDays, type RequestDraft } from "@/features/travel-requests/draft";
import { formatRequestBudget, requestBudgetModes } from "@/features/travel-requests/planning";

function SummarySection({ title, children, edit }: { title: string; children: ReactNode; edit?: ReactNode }) {
  return (
    <section className="space-y-2 p-3 sm:p-4">
      <div className="flex items-center justify-between gap-3">
        <h3 className="text-card-title font-title">{title}</h3>{edit}
      </div>
      {children}
    </section>
  );
}

export function RequestSummary({ draft, edit }: { draft: RequestDraft; edit?: (step: number, label: string) => ReactNode }) {
  const departure = draft.departure ? formatTransportDate(draft.departure) : "Flexible dates";
  const days = tripDays(draft);
  const total = draft.adults + draft.children;
  const preferences = [
    ["Pickup details (private)", draft.pickup], ["Drop-off details (private)", draft.dropoff], ["Transport preferences", draft.transport],
    ["Accommodation preferences", draft.accommodation], ["Special requirements", draft.requirements], ["Private notes", draft.notes],
  ];
  return (
    <div className="divide-y rounded-xl border text-label">
      <SummarySection title="Trip essentials" edit={edit?.(2, "trip details")}>
        <p className="break-words">{[placeLabel(draft.startingLocation), placeLabel(draft.destination)].filter(Boolean).join(" → ") || "Destination undecided"}</p>
        {Boolean(draft.additionalDestinations?.some(placeLabel)) && <p className="wrap-anywhere">Also visiting {draft.additionalDestinations?.map(placeLabel).filter(Boolean).join(", ")}</p>}
        <p>{departure}{draft.departureTime ? ` · ${draft.departureTime} Nepal time` : ""}{draft.returnDate ? ` – ${formatTransportDate(draft.returnDate)}` : ""}</p>
        <p>{draft.adults} {draft.adults === 1 ? "adult" : "adults"} · {draft.children} {draft.children === 1 ? "child" : "children"}{days > 0 ? ` · ${days} ${days === 1 ? "day" : "days"}` : ""}</p>
      </SummarySection>
      <SummarySection title="Requested services" edit={edit?.(1, "requirements")}>
        {draft.services.length ? <ul className="space-y-2">
          {draft.services.map((service) => <li key={service.category} className="break-words">
            <strong>{categories.find(({ id }) => id === service.category)?.name}</strong> · {service.quantity} {serviceContracts[service.category].unit.toLowerCase().slice(0, service.quantity === 1 ? -1 : undefined)} · {service.required ? "Must-have" : "Optional"}
            {serviceFields(service.category, "request").map(({ key, label }) => {
              const value = service.attributes?.[key];
              return value !== undefined && <p key={key}>{label} · {Array.isArray(value) ? value.join(", ") : value}</p>;
            })}
            {service.schedule?.dates && <p>{service.schedule.dates.mode === "exact" ? [
              service.schedule.dates.start && formatTransportDate(service.schedule.dates.start),
              service.schedule.dates.end && formatTransportDate(service.schedule.dates.end),
              service.schedule.dates.time && `${service.schedule.dates.time} Nepal time`,
            ].filter(Boolean).join(" · ") : `${service.schedule.dates.durationDays} flexible service days`}</p>}
            {service.schedule?.party && <p>{service.schedule.party.adults} adults · {service.schedule.party.children} {service.schedule.party.children === 1 ? "child" : "children"} for this service</p>}
            {service.schedule?.hours && <p>Tour duration · {service.schedule.hours} hours</p>}
            {service.matchingLocation && placeLabel(service.matchingLocation) &&
              <p>{serviceLocationLabels[service.category]} · {placeLabel(service.matchingLocation)}</p>}
            {Boolean(service.locations?.some(placeLabel)) && <p>Service locations · {service.locations?.map(placeLabel).filter(Boolean).join(", ")}</p>}
            {service.preference && <p>{service.preference}</p>}
            {service.details && <p>{service.details}</p>}
            {service.budgetMinor && <p>Budget: {formatRequestBudget(service.budgetMinor)}</p>}
          </li>)}
        </ul> : <p>No services chosen.</p>}
      </SummarySection>
      <SummarySection title="Itinerary and preferences" edit={edit?.(2, "itinerary")}>
        <p className="text-muted-foreground">{(draft.itineraryMode ?? (draft.stops.length ? "planned" : "flexible")) === "planned" ? "Traveller-planned stops" : "Open to itinerary suggestions"}</p>
        {!!draft.stops.length && <ol className="list-decimal space-y-1 pl-5">
          {draft.stops.map(({ location, day, details }, index) => <li key={index} className="break-words">
            {placeLabel(location) || "Location undecided"}{day ? ` · Day ${day}` : ""}{details ? ` · ${details}` : ""}
          </li>)}
        </ol>}
        {(draft.routeType || draft.vehicle || draft.luggage !== null) && <p>
          {[draft.routeType.replaceAll("-", " "), draft.vehicle, draft.luggage === null ? "" : `${draft.luggage} bags`].filter(Boolean).join(" · ")}
        </p>}
        <dl className="space-y-2">
          {preferences.filter(([, value]) => value).map(([label, value]) => <div key={label}>
            <dt className="font-semibold">{label}</dt><dd className="break-words whitespace-pre-wrap">{value}</dd>
          </div>)}
        </dl>
        {!draft.stops.length && !draft.routeType && !draft.vehicle && draft.luggage === null && !preferences.some(([, value]) => value) && <p>No additional preferences.</p>}
      </SummarySection>
      <SummarySection title="Budget" edit={edit?.(2, "budget")}>
        <p>{draft.budgetMinor ? `${formatRequestBudget(draft.budgetMinor)} · ${requestBudgetModes[draft.budgetMode]}` : "No budget entered."}</p>
        {allocatedBudget(draft) > 0 && <p>Service allocations · {formatRequestBudget(allocatedBudget(draft))}</p>}
        {draft.budgetMinor && <p className="text-muted-foreground">
          {formatRequestBudget(Math.round(draft.budgetMinor / total))} per traveller
          {days > 0 && ` · ${formatRequestBudget(Math.round(draft.budgetMinor / days))} per day`}
        </p>}
      </SummarySection>
    </div>
  );
}
