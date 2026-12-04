"use client";

import Link from "next/link";
import { useState, type ReactNode } from "react";
import { ArrowRight } from "lucide-react";
import { formatNpr } from "@/lib/money";
import { destinationHref } from "@/config/destinations";
import { Button } from "@/components/ui/button";
import { CommercePrice, CommerceSummary, MobileCommerceAction, MobileRate } from "@/features/listings/commerce-summary";
import { DetailLayout } from "@/features/listings/detail-layout";
import { PackageOffer } from "@/features/listings/package-offer";
import { ReviewFields, ReviewTotal, SelectionReview, useSelectionReview } from "@/features/listings/selection-review";
import { TransportDateField, TransportPartyField, TransportTimeField } from "@/features/catalogue/transport/search-form";
import { formatTransportDate, matchesTransportRoute, transportDateError } from "@/features/catalogue/transport/search";
import { charterItineraryLabels, charterPlanningHref, charterQuotationHref, readCharterItinerary } from "./quotation";
import { charterHref, charterLimits, charterNotice, charterPriceUnit, charterSearchPath, reviewCharter } from "./search";
import type { CharterItinerary, CharterPreference, CharterService } from "./types";

export function CharterPlanner({ service, canonical, initial, adjusted, initialItinerary, intro, children }: {
  service: Pick<CharterService, "id" | "title" | "routes" | "vehicle" | "terms">; canonical: string; initial: CharterPreference; adjusted: string; initialItinerary?: CharterItinerary; intro: ReactNode; children: ReactNode;
}) {
  const [preference, setPreference] = useState(initial);
  const [notice, setNotice] = useState(adjusted);
  const review = useSelectionReview();
  const [itinerary, setItinerary] = useState(initialItinerary ?? "one-way");
  const route = preference.origin && preference.destination
    ? service.routes.find((entry) => matchesTransportRoute(entry, preference)) : undefined;
  const selection = reviewCharter(service, preference, { itinerary });
  const quoteHref = charterQuotationHref({ ...preference, sourceListingId: service.id, vehicle: service.vehicle.id, itinerary: itinerary === "one-way" ? undefined : itinerary });

  function update(next: CharterPreference, nextItinerary = itinerary) {
    setPreference(next);
    setItinerary(nextItinerary);
    setNotice("");
    const validTime = transportDateError(next) ? { ...next, fromTime: "" } : next;
    window.history.replaceState(null, "", `${charterPlanningHref(canonical, validTime, nextItinerary)}${window.location.hash}`);
  }

  const rate = { amountMinor: service.terms.fare.amountMinor, unit: charterPriceUnit, comparison: true } as const;
  const fixed = selection.status === "example" ? selection : undefined;
  const needsQuote = selection.status === "quotation-required";
  const calculation = `1 vehicle × ${formatNpr(rate.amountMinor)} one way`;
  const quote = <Button asChild variant="outline" className="h-touch w-full">
    <Link href={quoteHref}>Explore custom trip quotes</Link>
  </Button>;

  return (
    <section aria-labelledby="charter-selection">
      <DetailLayout summary={<CommerceSummary title="Charter estimate" disclosure={charterNotice}
        price={needsQuote ? <p className="text-card-title font-semibold">Custom quote required</p>
          : <CommercePrice rate={rate} total={fixed?.totalMinor} calculation={calculation} />}
        action={fixed ? <Button className="h-touch w-full" onClick={review.show}>Review example charter</Button>
          : needsQuote ? quote : <Button asChild className="h-touch w-full"><a href="#charter-planner">Plan your charter</a></Button>}>
        {!needsQuote && quote}
        {needsQuote && route && itinerary === "one-way" && (
          <Link className="inline-flex min-h-touch items-center text-label text-link underline" href={charterHref(charterSearchPath, preference)}>
            Compare charters for this group
          </Link>
        )}
      </CommerceSummary>}>
        {route && <p data-slot="detail-route" className="flex flex-wrap items-center gap-2 text-label font-semibold">
          <Link href={destinationHref(route.origin.destinationId)} className="text-link hover:underline">{route.origin.label}</Link>
          <ArrowRight className="size-4 shrink-0" aria-hidden /><span className="sr-only">to</span>
          <Link href={destinationHref(route.destination.destinationId)} className="text-link hover:underline">{route.destination.label}</Link>
        </p>}
        {intro}
        <div id="charter-planner" data-slot="detail-selection" tabIndex={-1} className="min-w-0 space-y-4 border-t pt-5">
          <h2 id="charter-selection" className="text-section font-title">Plan your charter</h2>
          {notice && <p role="status" className="text-label text-muted-foreground">{notice}</p>}
          <PackageOffer name={service.vehicle.label} terms={`One vehicle · Up to ${service.vehicle.seats} passengers`}
            price={rate} details={<p>{service.terms.summary}</p>} selected />
          <div className="space-y-3 rounded-xl bg-muted p-3 sm:p-4">
            <label className="grid gap-1 text-label font-medium">
              Trip type
              <select className="form-control min-h-touch w-full" value={itinerary} onChange={(event) => {
                const choice = readCharterItinerary(event.target.value);
                if (choice) update(preference, choice);
              }}>
                {Object.entries(charterItineraryLabels).map(([id, label]) => <option key={id} value={id}>{label}</option>)}
              </select>
            </label>
            <label className="grid gap-1 text-label font-medium">
              One-way route
              <select name="route" className="form-control min-h-touch w-full" value={route?.id ?? ""} onChange={(event) => {
                const next = service.routes.find(({ id }) => id === event.target.value);
                if (next) update({ ...preference, origin: next.origin.id, destination: next.destination.id });
              }}>
                {!route && <option disabled value="">Choose a supported direction</option>}
                {service.routes.map((entry) => (
                  <option key={entry.id} value={entry.id}>{entry.origin.label} → {entry.destination.label}</option>
                ))}
              </select>
            </label>
            <div className="grid min-w-0 grid-cols-2 gap-2">
              <TransportDateField date={preference.fromDate} onChange={(fromDate) => update({
                ...preference, fromDate, fromTime: fromDate ? preference.fromTime : "",
              })} />
              <TransportPartyField charter limits={charterLimits} party={preference} onChange={update} />
            </div>
            <div className="max-w-56">
              <TransportTimeField time={preference.fromTime} onChange={(fromTime) => update({ ...preference, fromTime })} />
            </div>
          </div>
          {selection.status !== "example" && <p role="status" className="text-label text-muted-foreground">{selection.reason}</p>}
          <div className="lg:hidden">{quote}</div>
        </div>
        <section id="charter-terms" tabIndex={-1} aria-labelledby="charter-terms-heading" className="scroll-mt-16 space-y-2 border-t pt-5">
          <h2 id="charter-terms-heading" className="text-section font-title">Important charter terms</h2>
          <p className="text-label text-muted-foreground">{service.terms.summary}</p>
          {!service.terms.driverIncluded && <p className="text-label text-muted-foreground">Confirm driver inclusion and terms with the supplier.</p>}
        </section>
        {children}
      </DetailLayout>
      <MobileCommerceAction label="Mobile charter action"
        href={selection.status === "invalid" ? "#charter-planner" : undefined}
        price={needsQuote ? <p className="text-label font-semibold">Custom quote required</p> : <MobileRate rate={rate} total={fixed?.totalMinor} />}
        action={fixed ? <Button size="sm" className="h-touch shrink-0" onClick={review.show}>Review charter</Button>
          : needsQuote ? <Button asChild size="sm" className="h-touch shrink-0"><Link href={quoteHref}>Travel Bidding</Link></Button>
            : "Plan your charter"} />
      <SelectionReview review={review} ready={Boolean(fixed && route)} title="Review your example charter" disclosure={charterNotice} back="Done">
        {fixed && route && <>
          <ReviewFields fields={[
            ["Charter", service.title], ["Vehicle", `${service.vehicle.label} · ${fixed.vehicles} vehicle`],
            ["Pickup", route.origin.label], ["Drop-off", route.destination.label],
            ["Travel date", formatTransportDate(fixed.preference.fromDate)],
            ["Pickup time", fixed.preference.fromTime ? `${fixed.preference.fromTime} Nepal time` : "No preference"],
            ["Group size", `${fixed.preference.passengers} passengers`], ["Luggage", `${fixed.preference.bags} ${fixed.preference.bags === 1 ? "bag" : "bags"}`],
          ]} />
          <ReviewTotal amount={fixed.totalMinor} breakdown={<p className="text-label text-muted-foreground">{calculation}</p>} />
          <p className="text-label text-muted-foreground">{service.terms.summary}
            {!service.terms.driverIncluded && " Confirm driver inclusion and terms with the supplier."}
          </p>
        </>}
      </SelectionReview>
    </section>
  );
}
