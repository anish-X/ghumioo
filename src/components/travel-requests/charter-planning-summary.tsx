import { charterItineraryLabels } from "@/features/catalogue/charters/quotation";
import type { CharterQuotationContext } from "@/features/catalogue/charters/types";
import { formatTransportDate } from "@/features/catalogue/transport/search";
import { charterPlaces, charterServices } from "@/server/listings/charters";

export function CharterPlanningSummary({ context, canSubmit }: { context: CharterQuotationContext; canSubmit: boolean }) {
  const location = (id: string) => charterPlaces.find((place) => place.id === id)?.label ?? "To be decided";
  const source = charterServices.find(({ id }) => id === context.sourceListingId);
  return (
    <section aria-labelledby="charter-context" className="space-y-3 rounded-xl border bg-card p-4 sm:p-5">
      <h2 id="charter-context" className="text-card-title font-title">Your charter planning details</h2>
      <p className="text-label text-muted-foreground">{!canSubmit && "Request submission is not available yet. "}This planning context carries into your private draft. You can change the route, add stops, and describe multi-vehicle requirements there.</p>
      <dl className="grid grid-cols-[minmax(0,1fr)_minmax(0,1.5fr)] gap-2 text-label">
        <dt>Category</dt><dd>Bus Rentals</dd>
        <dt>Pickup</dt><dd>{location(context.origin)}</dd>
        <dt>Drop-off</dt><dd>{location(context.destination)}</dd>
        {context.fromDate && <><dt>Departure date</dt><dd>{formatTransportDate(context.fromDate)}</dd></>}
        {context.fromTime && <><dt>Preferred pickup</dt><dd>{context.fromTime} Nepal time</dd></>}
        <dt>Group size</dt><dd>{context.passengers} {context.passengers === 1 ? "passenger" : "passengers"}</dd>
        <dt>Luggage</dt><dd>{context.bags} {context.bags === 1 ? "bag" : "bags"}</dd>
        {context.vehicle && <><dt>Vehicle preference</dt><dd className="capitalize">{context.vehicle}</dd></>}
        {context.itinerary && <><dt>Itinerary</dt><dd>{charterItineraryLabels[context.itinerary]}</dd></>}
        {source && <><dt>Charter example</dt><dd>{source.title} · Example listing</dd></>}
      </dl>
    </section>
  );
}
