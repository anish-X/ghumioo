"use client";

import { useId, useRef, useState, type MouseEvent, type ReactNode } from "react";
import Link from "next/link";
import { ArrowRight } from "lucide-react";
import { destinationHref } from "@/config/destinations";
import { PriceDisplay } from "@/components/marketplace/listing-cards";
import { Button } from "@/components/ui/button";
import { CommercePrice, CommerceSummary, MobileCommerceAction, MobileRate } from "@/features/listings/commerce-summary";
import { DetailLayout } from "@/features/listings/detail-layout";
import { PackageOffer } from "@/features/listings/package-offer";
import { ReviewFields, ReviewTotal, SelectionReview, useSelectionReview } from "@/features/listings/selection-review";
import { formatNpr } from "@/lib/money";
import { TransportCapacity, TransportRouteLabel } from "./cards";
import {
  calculateTransportSelection, fitsTransportOption, formatTransportDate, transportDateError, transportExampleNotice, transportHref, transportPriceUnit,
} from "./search";
import { TransportDateField, TransportPartyField, TransportTimeField } from "./search-form";
import type { TransportOption, TransportPreference, TransportRoute, TransportSelection, TransportService } from "./types";

function TransportReview({ title, option, route, selection }: {
  title: string; option: TransportOption; route: TransportRoute; selection: TransportSelection;
}) {
  const fields: [string, string | undefined][] = [
    ["Service", title], ["Trip type", "One-way"],
    ["Pickup location", route.origin.label], ["Drop-off location", route.destination.label],
    ["Departure date", formatTransportDate(selection.fromDate)],
    ["Preferred pickup time", selection.fromTime ? `${selection.fromTime} Nepal time` : "Any time"],
    ["Vehicle option", option.name], ["Vehicles", "1 vehicle"],
    ["Passengers", String(selection.passengers)], ["Luggage items", String(selection.bags)],
  ];
  return (
    <>
      <ReviewFields fields={fields} />
      <ReviewTotal amount={selection.totalMinor}
        breakdown={<PriceDisplay amountMinor={option.fare.amountMinor} unit={transportPriceUnit} comparison />} />
      <p className="text-label text-muted-foreground">{option.pickupTerms}</p>
    </>
  );
}

export function TransportPlanner({ service, canonical, initial, initialOptionId, adjusted, intro, children }: {
  service: Pick<TransportService, "id" | "title" | "routes" | "options">;
  canonical: string; initial: TransportPreference; initialOptionId: string; adjusted: string; intro: ReactNode; children: ReactNode;
}) {
  const routeId = useId();
  const optionName = useId();
  const [preference, setPreference] = useState(initial);
  const [optionId, setOptionId] = useState(initialOptionId);
  const review = useSelectionReview();
  const [attempted, setAttempted] = useState(false);
  const [notice, setNotice] = useState(adjusted);
  const errorRef = useRef<HTMLParagraphElement>(null);
  const route = service.routes.find(({ origin, destination }) => origin.id === preference.origin && destination.id === preference.destination)!;
  const option = service.options.find(({ id }) => id === optionId)!;
  const fit = fitsTransportOption(option, preference);
  const { error, selection } = calculateTransportSelection(service, optionId, preference);

  function update(next: TransportPreference, nextOptionId = optionId) {
    setPreference(next);
    setOptionId(nextOptionId);
    setNotice("");
    const validTime = transportDateError(next) ? { ...next, fromTime: "" } : next;
    window.history.replaceState(null, "", `${transportHref(canonical, validTime, nextOptionId)}${window.location.hash}`);
  }

  function openReview(event: MouseEvent<HTMLButtonElement>) {
    if (!selection) {
      setAttempted(true);
      requestAnimationFrame(() => errorRef.current?.focus());
      return;
    }
    review.show(event);
  }

  const issue = (attempted || !fit) && error;
  const rate = { amountMinor: option.fare.amountMinor, unit: transportPriceUnit, comparison: true } as const;
  const actionLabel = selection ? "Review example journey" : "Plan your journey";
  const calculation = `1 vehicle × ${formatNpr(option.fare.amountMinor)} one way`;
  return (
    <section aria-labelledby="transport-options-title">
      <DetailLayout summary={<CommerceSummary title="Journey estimate" disclosure={transportExampleNotice}
        price={<CommercePrice rate={rate} total={selection?.totalMinor} calculation={calculation} />}
        action={<Button type="button" className="h-touch w-full" onClick={openReview}>{actionLabel}</Button>} />}>
        <div className="flex flex-wrap items-center gap-x-4 gap-y-2">
          <p data-slot="detail-route" className="flex flex-wrap items-center gap-2 text-label font-semibold">
            <Link href={destinationHref(route.origin.destinationId)} className="text-link hover:underline">{route.origin.label}</Link>
            <ArrowRight className="size-4 shrink-0" aria-hidden /><span className="sr-only">to</span>
            <Link href={destinationHref(route.destination.destinationId)} className="text-link hover:underline">{route.destination.label}</Link>
          </p>
          <TransportCapacity option={option} showVehicle={false} />
        </div>
        {intro}
        <div id="vehicle-options" data-slot="detail-selection" tabIndex={-1} className="space-y-4 border-t pt-5">
          <h2 id="transport-options-title" className="text-section font-title">Vehicle options</h2>
          {notice && <p role="status" className="rounded-lg bg-muted p-3 text-label">{notice} Review your current preferences below.</p>}
          <div className="grid items-start gap-3 rounded-xl bg-muted p-3 sm:p-4">
            <div className="grid min-w-0 gap-1">
              <label htmlFor={routeId} className="text-meta font-medium text-muted-foreground">One-way route</label>
              <select id={routeId} className="form-control h-touch w-full" value={route.id}
                onChange={(event) => {
                  const next = service.routes.find(({ id }) => id === event.target.value);
                  if (next) update({ ...preference, origin: next.origin.id, destination: next.destination.id });
                }}>
                {service.routes.map(({ id, origin, destination }) => <option key={id} value={id}>{origin.label} to {destination.label}</option>)}
              </select>
            </div>
            <div className="grid grid-cols-2 gap-2">
              <TransportDateField date={preference.fromDate} onChange={(value) => update({ ...preference, fromDate: value, fromTime: value ? preference.fromTime : "" })} />
              <TransportPartyField party={preference} onChange={update} />
            </div>
            <div className="max-w-56"><TransportTimeField time={preference.fromTime}
              onChange={(value) => update({ ...preference, fromTime: value })} /></div>
          </div>
          <fieldset className="min-w-0 space-y-2">
            <legend className="mb-2 text-label font-semibold">Vehicle class</legend>
            {service.options.map((candidate) => (
              <PackageOffer key={candidate.id} nameId={`${optionName}-${candidate.id}`}
                name={`Private ${candidate.name.toLowerCase()}`}
                terms={`Up to ${candidate.maxPassengers} passengers · ${candidate.maxBags} luggage items`}
                selected={candidate.id === optionId} price={{ amountMinor: candidate.fare.amountMinor, unit: transportPriceUnit, comparison: true }}
                control={<label className="inline-flex min-h-touch items-center gap-2 px-2 text-label font-semibold">
                  <input type="radio" name={optionName} value={candidate.id} checked={candidate.id === optionId}
                    aria-labelledby={`${optionName}-${candidate.id}`} className="size-4 shrink-0 accent-primary"
                    onChange={() => update(preference, candidate.id)} />
                  {candidate.id === optionId ? "Selected" : "Select"}
                </label>}
                details={<p>{candidate.pickupTerms}</p>} />
            ))}
          </fieldset>
          {issue && <p ref={errorRef} tabIndex={-1} role="alert" className="field-error scroll-mb-32">{error}</p>}
        </div>
        <section id="pickup" tabIndex={-1} className="scroll-mt-16 space-y-2 border-t pt-5" aria-labelledby="pickup-title">
          <h2 id="pickup-title" className="text-section font-title">Pickup and drop-off</h2>
          <p className="text-label font-medium"><TransportRouteLabel route={route} /></p>
          <p className="text-label text-muted-foreground">{option.pickupTerms}</p>
        </section>
        {children}
      </DetailLayout>
      <MobileCommerceAction label="Mobile journey estimate" complementary
        price={<MobileRate rate={rate} total={selection?.totalMinor} />}
        action={<Button type="button" size="sm" className="h-touch shrink-0" onClick={openReview}>{actionLabel}</Button>} />
      <SelectionReview review={review} ready={Boolean(selection)} title="Review your example journey" disclosure={transportExampleNotice} back="Back to vehicle options">
        {selection && <TransportReview title={service.title} option={option} route={route} selection={selection} />}
      </SelectionReview>
    </section>
  );
}
