"use client";

import { useId, useRef, useState, type MouseEvent } from "react";
import { CarFront } from "lucide-react";
import { PriceDisplay } from "@/components/marketplace/listing-cards";
import { Button } from "@/components/ui/button";
import { Dialog, DialogClose, DialogContent, DialogDescription, DialogHeader, DialogTitle } from "@/components/ui/dialog";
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
  const fields = [
    ["Service", title], ["Trip type", "One-way"],
    ["Pickup location", route.origin.label], ["Drop-off location", route.destination.label],
    ["Departure date", formatTransportDate(selection.fromDate)],
    ["Preferred pickup time", selection.fromTime ? `${selection.fromTime} Nepal time` : "Any time"],
    ["Vehicle option", option.name], ["Vehicles", "1 vehicle"],
    ["Passengers", String(selection.passengers)], ["Luggage items", String(selection.bags)],
  ];
  return (
    <>
      <DialogHeader>
        <DialogTitle>Review your example journey</DialogTitle>
        <DialogDescription>{transportExampleNotice}</DialogDescription>
      </DialogHeader>
      <dl className="grid grid-cols-2 gap-x-3 gap-y-3 text-label">
        {fields.map(([name, value]) => (
          <div key={name}><dt className="text-muted-foreground">{name}</dt><dd className="font-semibold">{value}</dd></div>
        ))}
      </dl>
      <div className="flex flex-wrap justify-between gap-2 rounded-lg bg-muted p-3 text-label">
        <div><p className="text-muted-foreground">Example vehicle fare</p><PriceDisplay amountMinor={option.fare.amountMinor} unit={transportPriceUnit} /></div>
        <div><p className="text-muted-foreground">Example total</p><p className="text-card-title font-bold tabular-nums">{formatNpr(selection.totalMinor)}</p></div>
      </div>
      <p className="text-label text-muted-foreground">{option.pickupTerms}</p>
      <DialogClose asChild><Button type="button" variant="outline" className="justify-self-end">Back to vehicle options</Button></DialogClose>
    </>
  );
}

export function TransportPlanner({ service, canonical, initial, initialOptionId, adjusted }: {
  service: Pick<TransportService, "id" | "title" | "routes" | "options">;
  canonical: string; initial: TransportPreference; initialOptionId: string; adjusted: string;
}) {
  const routeId = useId();
  const optionName = useId();
  const [preference, setPreference] = useState(initial);
  const [optionId, setOptionId] = useState(initialOptionId);
  const [reviewOpen, setReviewOpen] = useState(false);
  const [attempted, setAttempted] = useState(false);
  const [notice, setNotice] = useState(adjusted);
  const opener = useRef<HTMLButtonElement>(null);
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
    opener.current = event.currentTarget;
    setReviewOpen(true);
  }

  const issue = (attempted || !fit) && error;
  return (
    <section id="vehicle-options" aria-labelledby="transport-options-title" className="scroll-mt-5 space-y-4 border-t pt-5">
      <h2 id="transport-options-title" className="text-section font-title">Vehicle options</h2>
      <div className="grid min-w-0 items-start gap-4 lg:grid-cols-[minmax(0,1fr)_19rem] lg:gap-6">
        <div className="min-w-0 space-y-3">
          {notice && <p role="status" className="rounded-lg bg-muted p-3 text-label">{notice} Review your current preferences below.</p>}
          <div className="grid items-start gap-3 rounded-xl border p-3 sm:p-4">
            <div className="grid min-w-0 gap-1">
              <label htmlFor={routeId} className="text-meta font-medium text-muted-foreground">One-way route</label>
              <select id={routeId} className="form-control h-control w-full" value={route.id}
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
              <label key={candidate.id} className="grid min-h-touch cursor-pointer grid-cols-[auto_minmax(0,1fr)] items-start gap-x-3 gap-y-2 rounded-xl border bg-card p-3 has-checked:border-primary sm:grid-cols-[auto_minmax(0,1fr)_auto] sm:p-4">
                <input type="radio" name={optionName} value={candidate.id} checked={candidate.id === optionId}
                  className="mt-1.5 size-4 shrink-0 accent-primary" onChange={() => update(preference, candidate.id)} />
                <span className="min-w-0 space-y-1">
                  <span className="block text-card-title font-semibold">Private {candidate.name.toLowerCase()}</span>
                  <TransportCapacity option={candidate} showVehicle={false} />
                </span>
                <span className="col-start-2 text-meta text-muted-foreground sm:col-start-auto">
                  <strong className="text-card-title font-bold text-foreground tabular-nums">{formatNpr(candidate.fare.amountMinor)}</strong> per {transportPriceUnit}
                </span>
              </label>
            ))}
          </fieldset>
          {issue && <p ref={errorRef} tabIndex={-1} role="alert" className="field-error scroll-mb-32">{error}</p>}
          <section className="space-y-2 rounded-xl border p-3 sm:p-4" aria-label="Pickup and drop-off">
            <h3 className="text-card-title font-title">Pickup and drop-off</h3>
            <p className="text-label font-medium"><TransportRouteLabel route={route} /></p>
            <p className="text-label text-muted-foreground">{option.pickupTerms}</p>
          </section>
        </div>
        <aside aria-label="Journey estimate" className="hidden space-y-3 rounded-xl border bg-card p-4 lg:sticky lg:top-6 lg:block">
          <div className="flex items-center gap-2 text-label font-semibold"><CarFront className="size-4" aria-hidden /> Example vehicle fare</div>
          <PriceDisplay amountMinor={option.fare.amountMinor} unit={transportPriceUnit} />
          <p className="text-label text-muted-foreground">{transportExampleNotice}</p>
          <Button type="button" className="w-full" onClick={openReview}>Review example journey</Button>
        </aside>
      </div>
      <aside aria-label="Mobile journey estimate"
        className="fixed inset-x-0 bottom-0 z-(--layer-sticky) border-t bg-card shadow-sticky lg:hidden">
        <div className="page-container flex items-center justify-between gap-2 pt-2 pb-[max(0.625rem,env(safe-area-inset-bottom))]">
          <div className="min-w-0">
            <p className="text-meta text-muted-foreground">Example fare</p>
            <p className="font-semibold tabular-nums">{formatNpr(option.fare.amountMinor)}</p>
          </div>
          <Button type="button" size="sm" className="min-h-touch shrink-0" onClick={openReview}>Review example journey</Button>
        </div>
      </aside>
      <Dialog open={reviewOpen && Boolean(selection)} onOpenChange={setReviewOpen}>
        {selection && (
          <DialogContent className="overscroll-contain" onCloseAutoFocus={(event) => {
            event.preventDefault();
            opener.current?.focus();
          }}>
            <TransportReview title={service.title} option={option} route={route} selection={selection} />
          </DialogContent>
        )}
      </Dialog>
    </section>
  );
}
