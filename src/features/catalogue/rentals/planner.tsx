"use client";

import { useId, useRef, useState, type MouseEvent, type ReactNode } from "react";
import { PriceDisplay } from "@/components/marketplace/listing-cards";
import { Button } from "@/components/ui/button";
import { CommercePrice, CommerceSummary, MobileCommerceAction, MobileRate } from "@/features/listings/commerce-summary";
import { DetailLayout } from "@/features/listings/detail-layout";
import { PackageOffer } from "@/features/listings/package-offer";
import { ReviewFields, ReviewTotal, SelectionReview, useSelectionReview } from "@/features/listings/selection-review";
import { formatNpr } from "@/lib/money";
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
        {fields.map(([name, value]) => value && (
          <div key={name}><dt className="font-semibold">{name}</dt><dd className="text-muted-foreground">{value}</dd></div>
        ))}
      </dl>
      <p className="text-label text-muted-foreground">{terms.operatorQuestions}</p>
    </>
  );
}

function Review({ offer, selection }: { offer: RentalOffer; selection: RentalSelection }) {
  const fields: [string, string | undefined][] = [
    ["Vehicle", offer.title], ["Rental category", offer.category.name],
    ["Pickup location", offer.pickup.label], ["Return location", offer.returns.find(({ id }) => id === selection.destination)?.label],
    ["Pickup date and time", `${formatRentalDate(selection.fromDate)}, ${selection.fromTime}`],
    ["Return date and time", `${formatRentalDate(selection.toDate)}, ${selection.toTime}`],
    ["Elapsed rental duration", formatRentalDuration(selection.durationMinutes)],
    ["Billable duration", billableDays(selection.billableUnits)],
    ["Age preference", selection.age ? String(selection.age) : undefined],
    ["Licence preference", selection.licence && (selection.licence === "nepal" ? "Nepal" : "Other country")],
  ];
  return (
    <>
      <ReviewFields fields={fields} />
      <ReviewTotal amount={selection.totalMinor} label="Example rental total"
        breakdown={<div className="flex flex-wrap items-baseline gap-x-2 gap-y-0.5">
          <span className="text-meta text-muted-foreground">{selection.billableUnits} ×</span>
          <PriceDisplay amountMinor={selection.unitAmountMinor} unit="vehicle per day" comparison />
        </div>} />
      {selection.refundableDepositMinor !== undefined && <p className="text-label">Separate refundable deposit <strong>{formatNpr(selection.refundableDepositMinor)}</strong></p>}
      <p className="text-label text-muted-foreground">{rentalBilling} {offer.option.terms.operatorQuestions}</p>
    </>
  );
}

export function RentalPlanner({ offer, canonical, initial, facets, adjusted, intro, children }: {
  offer: RentalOffer; canonical: string; initial: RentalPreference; facets: RentalFacets; adjusted: boolean; intro: ReactNode; children: ReactNode;
}) {
  const returnId = useId();
  const [preference, setPreference] = useState(initial);
  const [notice, setNotice] = useState(adjusted);
  const [attempted, setAttempted] = useState(false);
  const review = useSelectionReview();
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
    review.show(event);
  }

  const rate = { amountMinor: option.terms.rate.amountMinor, unit: "vehicle per day", comparison: true } as const;
  const actionLabel = selection ? "Review example rental" : "Select rental options";
  const calculation = selection && `${billableDays(selection.billableUnits)} × ${formatNpr(rate.amountMinor)} per vehicle per day`;

  return (
    <>
      <DetailLayout summary={<CommerceSummary title="Rental price summary" disclosure={rentalNotice}
        price={<><CommercePrice rate={rate} total={selection?.totalMinor} calculation={calculation} />
          {selection && <p className="text-meta text-muted-foreground">{formatRentalDuration(selection.durationMinutes)} elapsed</p>}
          {selection?.refundableDepositMinor !== undefined && <p className="text-label">Separate refundable deposit <strong>{formatNpr(selection.refundableDepositMinor)}</strong></p>}
        </>}
        action={<Button type="button" className="h-touch w-full" onClick={openReview}>{actionLabel}</Button>} />}>
        {intro}
        <section id="rental-options" data-slot="detail-selection" tabIndex={-1} aria-labelledby="rental-options-title" className="space-y-4 border-t pt-5">
          <h2 id="rental-options-title" className="text-section font-title">Rental options</h2>
          {notice && <p role="status" className="rounded-lg bg-muted p-3 text-label">Some preferences were adjusted for this vehicle. Check the selection below.</p>}
          <PackageOffer name={`${option.vehicleClass.label} class`} price={rate}
            terms={rentalBilling} details={<TermsList terms={option.terms} rider={rider} />} />
          <div className="space-y-3 rounded-xl bg-muted p-3 sm:p-4">
            <div className="grid items-center gap-2 sm:grid-cols-2">
              <div className="space-y-1"><p className="text-meta text-muted-foreground">Pickup location</p><p className="text-label font-semibold">{offer.pickup.label}</p></div>
              {offer.returns.length > 1 ? (
                <div className="grid gap-1">
                  <label htmlFor={returnId} className="text-meta text-muted-foreground">Return location</label>
                  <select id={returnId} className="form-control h-touch w-full" value={preference.destination || offer.pickup.id}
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
          </div>
          {selection && <p className="text-label text-muted-foreground">{formatRentalDuration(selection.durationMinutes)} elapsed · {billableDays(selection.billableUnits)} billed</p>}
        </section>
        <section id="rental-conditions" tabIndex={-1} className="scroll-mt-16 space-y-3 border-t pt-5" aria-labelledby="rental-conditions-title">
          <h2 id="rental-conditions-title" className="text-section font-title">Rental conditions</h2>
          <TermsList terms={option.terms} rider={rider} />
        </section>
        {children}
      </DetailLayout>
      <MobileCommerceAction label="Mobile rental action" complementary
        price={<MobileRate rate={rate} total={selection?.totalMinor} />}
        action={<Button type="button" size="sm" className="h-touch shrink-0" onClick={openReview}>{actionLabel}</Button>} />
      <SelectionReview review={review} ready={Boolean(selection)} title="Review your example rental"
        disclosure={`${rentalNotice} Times are Nepal local time.`} back="Back to rental options">
        {selection && <Review offer={offer} selection={selection} />}
      </SelectionReview>
    </>
  );
}
