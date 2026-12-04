"use client";

import Link from "next/link";
import { useState } from "react";
import { ArrowRight } from "lucide-react";
import { PriceDisplay } from "@/components/marketplace/listing-cards";
import { Button } from "@/components/ui/button";
import { Dialog, DialogClose, DialogContent, DialogDescription, DialogHeader, DialogTitle, DialogTrigger } from "@/components/ui/dialog";
import { TransportDateField, TransportPartyField, TransportTimeField } from "@/features/catalogue/transport/search-form";
import { formatTransportDate, matchesTransportRoute, transportDateError } from "@/features/catalogue/transport/search";
import { CharterCapacity } from "./cards";
import { charterQuotationHref } from "./quotation";
import { charterHref, charterLimits, charterNotice, charterPriceUnit, charterSearchPath, reviewCharter } from "./search";
import type { CharterPreference, CharterService } from "./types";

export function CharterPlanner({ service, canonical, initial, adjusted }: {
  service: Pick<CharterService, "id" | "title" | "routes" | "vehicle" | "terms">; canonical: string; initial: CharterPreference; adjusted: string;
}) {
  const [preference, setPreference] = useState(initial);
  const [notice, setNotice] = useState(adjusted);
  const [reviewOpen, setReviewOpen] = useState(false);
  const route = preference.origin && preference.destination
    ? service.routes.find((entry) => matchesTransportRoute(entry, preference)) : undefined;
  const selection = reviewCharter(service, preference);
  const quoteHref = charterQuotationHref({ ...preference, sourceListingId: service.id, vehicle: service.vehicle.id });

  function update(next: CharterPreference) {
    setPreference(next);
    setNotice("");
    const validTime = transportDateError(next) ? { ...next, fromTime: "" } : next;
    window.history.replaceState(null, "", `${charterHref(canonical, validTime)}${window.location.hash}`);
  }

  return (
    <section aria-labelledby="charter-selection" className="grid items-start gap-4 lg:grid-cols-[minmax(0,1fr)_19rem] lg:gap-6">
      <div className="min-w-0 space-y-4 rounded-xl border p-4 sm:p-5">
        <div className="space-y-1">
          <h2 id="charter-selection" className="text-section font-title">Plan your charter</h2>
          <p className="text-label text-muted-foreground">One {service.vehicle.label.toLowerCase()} for a one-way trip</p>
          <CharterCapacity service={service} />
        </div>
        {notice && <p role="status" className="text-label text-muted-foreground">{notice}</p>}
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
        <div className="space-y-1 border-t pt-3">
          <h3 className="text-card-title font-title">Important terms</h3>
          <p className="text-label text-muted-foreground">{service.terms.summary}</p>
          {!service.terms.driverIncluded && <p className="text-label text-muted-foreground">Confirm driver inclusion and terms with the supplier.</p>}
        </div>
      </div>
      <aside aria-label="Charter estimate" className="space-y-3 rounded-xl border bg-card p-4 lg:sticky lg:top-6">
        <h3 className="text-card-title font-title">Charter estimate</h3>
        <p className="text-label text-muted-foreground">{charterNotice}</p>
        {selection.status !== "example" && (
          <p id="charter-review-reason" role="status" className="text-label font-medium">{selection.reason}</p>
        )}
        {selection.status === "quotation-required" && route && (
          <Button asChild variant="link" size="sm" className="h-auto min-h-touch whitespace-normal px-0 text-left">
            <Link href={charterHref(charterSearchPath, preference)}>Compare charters for this group</Link>
          </Button>
        )}
        <Button asChild variant="outline" className="min-h-touch w-full whitespace-normal">
          <Link href={quoteHref}>Explore custom trip quotes</Link>
        </Button>
        <Dialog open={reviewOpen} onOpenChange={setReviewOpen}>
          <div className="fixed inset-x-0 bottom-0 z-(--layer-sticky) border-t bg-card px-4 pt-2 pb-[max(0.5rem,env(safe-area-inset-bottom))] lg:static lg:space-y-2 lg:border-t lg:p-0 lg:pt-3">
            <div className="mx-auto flex max-w-xl flex-wrap items-center justify-between gap-2 lg:block lg:space-y-2">
              {selection.status === "quotation-required" ? (
                <>
                  <p className="text-label font-semibold">Custom quote required</p>
                  <Button asChild size="sm" className="min-h-touch lg:hidden">
                    <Link href={quoteHref}>Travel Bidding <ArrowRight aria-hidden /></Link>
                  </Button>
                </>
              ) : (
                <>
                  <div>
                    <p className="text-meta text-muted-foreground">{selection.status === "example" ? "Example total" : "Example fare"}</p>
                    <PriceDisplay amountMinor={service.terms.fare.amountMinor} unit={charterPriceUnit} />
                  </div>
                  <DialogTrigger asChild>
                    <Button size="sm" className="min-h-touch lg:w-full" disabled={selection.status !== "example"}
                      aria-describedby={selection.status === "invalid" ? "charter-review-reason" : undefined}>
                      Review example charter
                    </Button>
                  </DialogTrigger>
                </>
              )}
            </div>
          </div>
          {selection.status === "example" && route && (
            <DialogContent className="overscroll-contain">
              <DialogHeader>
                <DialogTitle>Review your example charter</DialogTitle>
                <DialogDescription>{charterNotice}</DialogDescription>
              </DialogHeader>
              <dl className="grid grid-cols-[minmax(0,1fr)_minmax(0,1.6fr)] gap-2 text-label">
                <dt>Charter</dt><dd className="font-medium">{service.title}</dd>
                <dt>Vehicle</dt><dd>{service.vehicle.label} · {selection.vehicles} vehicle</dd>
                <dt>Pickup</dt><dd>{route.origin.label}</dd>
                <dt>Drop-off</dt><dd>{route.destination.label}</dd>
                <dt>Travel date</dt><dd>{formatTransportDate(selection.preference.fromDate)}</dd>
                <dt>Pickup time</dt><dd>{selection.preference.fromTime ? `${selection.preference.fromTime} Nepal time` : "No preference"}</dd>
                <dt>Group size</dt><dd>{selection.preference.passengers} passengers</dd>
                <dt>Luggage</dt><dd>{selection.preference.bags} {selection.preference.bags === 1 ? "bag" : "bags"}</dd>
              </dl>
              <p className="border-t pt-3 text-label text-muted-foreground">{service.terms.summary}
                {!service.terms.driverIncluded && " Confirm driver inclusion and terms with the supplier."}
              </p>
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div>
                  <p className="text-meta text-muted-foreground">Example total</p>
                  <PriceDisplay amountMinor={selection.totalMinor} unit={charterPriceUnit} />
                </div>
                <DialogClose asChild><Button variant="outline">Done</Button></DialogClose>
              </div>
            </DialogContent>
          )}
        </Dialog>
      </aside>
    </section>
  );
}
