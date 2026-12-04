"use client";

import { useId, useRef, useState, type MouseEvent } from "react";
import { PriceDisplay } from "@/components/marketplace/listing-cards";
import { Button } from "@/components/ui/button";
import { Dialog, DialogClose, DialogContent, DialogDescription, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { formatNpr } from "@/lib/money";
import { RentalSpecificationList } from "./cards";
import { RentalEligibilityFields, RentalTimingFields } from "./search-form";
import {
  calculateRentalSelection, emptyRentalPreference, formatRentalDate, formatRentalDuration, isRentalTime,
  rentalBilling, rentalHref, rentalNotice, type RentalFacets,
} from "./search";
import type { RentalOffer, RentalPreference, RentalSelection, RentalTerms } from "./types";

function billableDays(units: number) {
  return `${units} ${units === 1 ? "day" : "days"}`;
}

function TermsList({ terms, rider }: { terms: RentalTerms; rider: boolean }) {
  const fields = [
    [rider ? "Rider eligibility" : "Driver eligibility", terms.eligibility ?? (terms.minimumAge
      ? `Example minimum age ${terms.minimumAge}. Confirm accepted licence documents with the operator.` : undefined)],
    ["Security deposit", terms.refundableDepositMinor === undefined ? undefined : formatNpr(terms.refundableDepositMinor)],
    ["Insurance", terms.insurance], ["Mileage", terms.mileage], ["Fuel", terms.fuel],
    ["Pickup and return arrangements", terms.handover], ["Cancellation", terms.cancellation],
  ];
  return (
    <>
      <dl className="grid gap-2 text-label sm:grid-cols-2">
        {fields.map(([name, value]) => (
          <div key={name}><dt className="font-semibold">{name}</dt><dd className="text-muted-foreground">{value ?? "Ask the rental operator"}</dd></div>
        ))}
      </dl>
      <p className="text-label text-muted-foreground">{terms.operatorQuestions}</p>
    </>
  );
}

function Review({ offer, selection }: { offer: RentalOffer; selection: RentalSelection }) {
  const fields = [
    ["Vehicle", offer.title], ["Rental category", offer.category.name],
    ["Pickup location", offer.pickup.label], ["Return location", offer.returns.find(({ id }) => id === selection.destination)?.label],
    ["Pickup date and time", `${formatRentalDate(selection.fromDate)}, ${selection.fromTime}`],
    ["Return date and time", `${formatRentalDate(selection.toDate)}, ${selection.toTime}`],
    ["Elapsed rental duration", formatRentalDuration(selection.durationMinutes)],
    ["Billable duration", billableDays(selection.billableUnits)],
    ...(selection.age ? [["Age preference", String(selection.age)]] : []),
    ...(selection.licence ? [["Licence preference", selection.licence === "nepal" ? "Nepal" : "Other country"]] : []),
  ];
  return (
    <>
      <DialogHeader>
        <DialogTitle>Review your example rental</DialogTitle>
        <DialogDescription>{rentalNotice} Times are Nepal local time.</DialogDescription>
      </DialogHeader>
      <dl className="grid grid-cols-2 gap-3 text-label">
        {fields.map(([name, value]) => (
          <div key={name}><dt className="text-muted-foreground">{name}</dt><dd className="font-semibold">{value}</dd></div>
        ))}
      </dl>
      <div className="flex flex-wrap justify-between gap-3 rounded-lg bg-muted p-3 text-label">
        <div><p className="text-muted-foreground">Example daily rate</p><PriceDisplay amountMinor={selection.unitAmountMinor} unit="vehicle per day" /></div>
        <div><p className="text-muted-foreground">Example rental total</p><p className="text-card-title font-bold tabular-nums">{formatNpr(selection.totalMinor)}</p></div>
        {selection.refundableDepositMinor !== undefined && <p className="w-full">Separate refundable deposit <strong>{formatNpr(selection.refundableDepositMinor)}</strong></p>}
      </div>
      <p className="text-label text-muted-foreground">{rentalBilling} {offer.option.terms.operatorQuestions}</p>
      <DialogClose asChild><Button type="button" variant="outline" className="justify-self-end">Back to rental options</Button></DialogClose>
    </>
  );
}

export function RentalPlanner({ offer, canonical, initial, facets, adjusted }: {
  offer: RentalOffer; canonical: string; initial: RentalPreference; facets: RentalFacets; adjusted: boolean;
}) {
  const returnId = useId();
  const [preference, setPreference] = useState(initial);
  const [notice, setNotice] = useState(adjusted);
  const [attempted, setAttempted] = useState(false);
  const [reviewOpen, setReviewOpen] = useState(false);
  const opener = useRef<HTMLButtonElement>(null);
  const errorRef = useRef<HTMLParagraphElement>(null);
  const { option } = offer;
  const { error, selection } = calculateRentalSelection(offer, option.id, preference);
  const rider = offer.category.id === "bike-scooter-rentals";

  function update(next: RentalPreference) {
    setPreference(next);
    setNotice(false);
    const { fromTime, toTime } = next;
    const url = rentalHref(canonical, {
      ...next, ...facets, fromTime: isRentalTime(fromTime) ? fromTime : "", toTime: isRentalTime(toTime) ? toTime : "",
    }, { optionId: option.id });
    window.history.replaceState(null, "", `${url}${window.location.hash}`);
  }

  function openReview(event: MouseEvent<HTMLButtonElement>) {
    if (!calculateRentalSelection(offer, option.id, preference).selection) {
      setAttempted(true);
      requestAnimationFrame(() => errorRef.current?.focus());
      return;
    }
    opener.current = event.currentTarget;
    setReviewOpen(true);
  }

  return (
    <section id="rental-options" aria-labelledby="rental-options-title" className="scroll-mt-5 space-y-4 border-t pt-5">
      <h2 id="rental-options-title" className="text-section font-title">Rental options</h2>
      <div className="grid min-w-0 items-start gap-4 lg:grid-cols-[minmax(0,1fr)_20rem] lg:gap-6">
        <div className="min-w-0 space-y-4">
          {notice && <p role="status" className="rounded-lg bg-muted p-3 text-label">Some preferences were adjusted for this vehicle. Check the selection below.</p>}
          <section className="space-y-3 rounded-xl border p-3 sm:p-4" aria-labelledby="rental-class-title">
            <div className="flex flex-wrap items-baseline justify-between gap-2">
              <h3 id="rental-class-title" className="text-card-title font-title">{option.vehicleClass.label} class</h3>
              <PriceDisplay amountMinor={option.terms.rate.amountMinor} unit="vehicle per day" />
            </div>
            <RentalSpecificationList specifications={option.specifications} />
            <div className="grid items-center gap-2 sm:grid-cols-2">
              <div className="space-y-1"><p className="text-meta text-muted-foreground">Pickup location</p><p className="text-label font-semibold">{offer.pickup.label}</p></div>
              {offer.returns.length > 1 ? (
                <div className="grid gap-1">
                  <label htmlFor={returnId} className="text-meta text-muted-foreground">Return location</label>
                  <select id={returnId} className="form-control h-control w-full" value={preference.destination || offer.pickup.id}
                    onChange={(event) => update({ ...preference, destination: event.target.value === offer.pickup.id ? "" : event.target.value })}>
                    {offer.returns.map(({ id, label }) => <option key={id} value={id}>{label}{id === offer.pickup.id ? " (same as pickup)" : ""}</option>)}
                  </select>
                </div>
              ) : <div className="space-y-1"><p className="text-meta text-muted-foreground">Return location</p><p className="text-label font-semibold">{offer.pickup.label}</p></div>}
            </div>
            <RentalTimingFields value={preference} onChange={(interval) => update({ ...preference, ...interval })} />
            <p className="text-meta text-muted-foreground">Pickup and return times are Nepal local time.</p>
            <RentalEligibilityFields preference={preference} rider={rider} onChange={update} />
            {attempted && error && <p ref={errorRef} tabIndex={-1} role="alert" className="field-error scroll-mb-32">{error}</p>}
            <Button type="button" size="sm" variant="ghost" onClick={() => {
              setAttempted(false);
              update({ ...emptyRentalPreference, origin: offer.pickup.id });
            }}>Reset rental preferences</Button>
          </section>
        </div>
        <aside aria-label="Rental price summary" className="space-y-3 rounded-xl border bg-card p-4 lg:sticky lg:top-6 lg:col-start-2 lg:row-span-2 lg:row-start-1">
          <h3 className="text-card-title font-title">Price summary</h3>
          <PriceDisplay amountMinor={option.terms.rate.amountMinor} unit="vehicle per day" />
          <div aria-live="polite" className="space-y-1 border-t pt-2 text-label">
            {selection ? (
              <>
                <p className="text-muted-foreground">{formatRentalDuration(selection.durationMinutes)} elapsed · {billableDays(selection.billableUnits)} billed</p>
                <p className="flex flex-wrap justify-between gap-2 font-semibold">Example total <strong className="tabular-nums">{formatNpr(selection.totalMinor)}</strong></p>
                {selection.refundableDepositMinor !== undefined && <p>Separate refundable deposit <strong>{formatNpr(selection.refundableDepositMinor)}</strong></p>}
              </>
            ) : <p className="text-muted-foreground">Set a valid rental period for a total.</p>}
          </div>
          <p className="text-meta text-muted-foreground">{rentalBilling} Confirm rates and availability with the operator.</p>
          <Button type="button" className="hidden w-full lg:inline-flex" onClick={openReview}>Review example rental</Button>
        </aside>
        <section className="space-y-3 rounded-xl border p-3 sm:p-4 lg:col-start-1" aria-labelledby="rental-conditions-title">
          <h3 id="rental-conditions-title" className="text-card-title font-title">Rental conditions</h3>
          <TermsList terms={option.terms} rider={rider} />
        </section>
      </div>
      <aside aria-label="Mobile rental action" className="fixed inset-x-0 bottom-0 z-(--layer-sticky) border-t bg-card shadow-sticky lg:hidden">
        <div className="page-container flex items-center justify-between gap-2 pt-2 pb-[max(0.625rem,env(safe-area-inset-bottom))]">
          <div className="min-w-0">
            <p className="text-meta text-muted-foreground">{selection ? "Example total" : "Example daily rate"}</p>
            <p className="font-semibold tabular-nums">{formatNpr(selection ? selection.totalMinor : option.terms.rate.amountMinor)}</p>
          </div>
          <Button type="button" size="sm" className="min-h-touch shrink-0" onClick={openReview}>Review example rental</Button>
        </div>
      </aside>
      <Dialog open={reviewOpen && Boolean(selection)} onOpenChange={setReviewOpen}>
        {selection && (
          <DialogContent className="overscroll-contain" onCloseAutoFocus={(event) => {
            event.preventDefault();
            opener.current?.focus();
          }}>
            <Review offer={offer} selection={selection} />
          </DialogContent>
        )}
      </Dialog>
    </section>
  );
}
