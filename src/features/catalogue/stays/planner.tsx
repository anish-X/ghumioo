"use client";

import { useId, useRef, useState, type MouseEvent, type ReactNode } from "react";
import { BedDouble, Coffee, Users } from "lucide-react";
import { CardImage } from "@/components/marketplace/card-image";
import { PriceDisplay } from "@/components/marketplace/listing-cards";
import { Button } from "@/components/ui/button";
import { CommercePrice, CommerceSummary, MobileCommerceAction, MobileRate } from "@/features/listings/commerce-summary";
import { DetailLayout } from "@/features/listings/detail-layout";
import { PackageOffer } from "@/features/listings/package-offer";
import { ReviewFields, ReviewTotal, SelectionReview, useSelectionReview } from "@/features/listings/selection-review";
import { formatNpr } from "@/lib/money";
import { StayDateField, StayGuestField } from "./search-form";
import { formatStayDate, type StayCriteria } from "./search";
import { calculateStaySelection, stayExampleNotice } from "./selection";
import { stayPreferenceHref } from "./preferences";
import type { StayPreference, StayProperty, StayRate, StayRoom, StaySelection } from "./types";

const missingPolicies = "Check-in and check-out times, child policies and cancellation terms need supplier confirmation.";

function StayReview({ property, room, rate, selection }: { property: StayProperty; room: StayRoom; rate: StayRate; selection: StaySelection }) {
  const { rooms, adults, nights } = selection;
  return (
    <>
      <ReviewFields fields={[
        ["Property", property.name], ["Room", room.name], ["Rate plan", rate.name],
        ["Check-in", formatStayDate(selection.fromDate)], ["Check-out", formatStayDate(selection.toDate)],
        ["Length of stay", `${nights} ${nights === 1 ? "night" : "nights"}`],
        ["Rooms and guests", `${rooms} ${rooms === 1 ? "room" : "rooms"}, ${adults} ${adults === 1 ? "adult" : "adults"}`],
        ["Example room allocation", rooms > 1 && selection.adultAllocation
          .map((count, index) => `Room ${index + 1}: ${count} ${count === 1 ? "adult" : "adults"}`).join(" · "), true],
      ]} />
      <ReviewTotal amount={selection.totalMinor} label="Example stay total"
        breakdown={<div className="flex flex-wrap items-baseline gap-x-2 gap-y-0.5">
          <span className="text-meta text-muted-foreground">{rooms} × {nights} {nights === 1 ? "night" : "nights"} ×</span>
          <PriceDisplay amountMinor={rate.amountMinor} unit="room per night" />
        </div>} />
      <p className="text-meta text-muted-foreground">{rate.cancellation ?? missingPolicies}</p>
    </>
  );
}

export function StayPlanner({ property, canonical, initial, initialRoomId, initialRateId, intro, children }: {
  property: StayProperty; canonical: string; initial: StayCriteria; initialRoomId: string; initialRateId: string; intro: ReactNode; children: ReactNode;
}) {
  const [preference, setPreference] = useState<StayPreference>(initial);
  const [choice, setChoice] = useState({ roomId: initialRoomId, rateId: initialRateId });
  const review = useSelectionReview();
  const [attemptedReview, setAttemptedReview] = useState(false);
  const issueRef = useRef<HTMLParagraphElement>(null);
  const id = useId();
  const room = property.rooms.find(({ id }) => id === choice.roomId)!;
  const rate = room.rates.find(({ id }) => id === choice.rateId)!;
  const result = calculateStaySelection(property, room.id, rate.id, preference);
  const { selection } = result;

  function update(next: StayPreference, roomId = room.id, rateId = rate.id) {
    setPreference(next);
    setChoice({ roomId, rateId });
    if (next.fromDate && !next.toDate) return;
    const href = stayPreferenceHref(canonical, { ...initial, ...next }, roomId, rateId);
    window.history.replaceState(null, "", `${href}${window.location.hash}`);
  }

  function openReview(event: MouseEvent<HTMLButtonElement>) {
    const current = calculateStaySelection(property, room.id, rate.id, preference);
    if (current.error) {
      setAttemptedReview(true);
      requestAnimationFrame(() => issueRef.current?.focus());
      return;
    }
    review.show(event);
  }

  const unit = { amountMinor: rate.amountMinor, unit: "room per night" } as const;
  const calculation = selection && `${selection.rooms} ${selection.rooms === 1 ? "room" : "rooms"} × ${selection.nights} ${selection.nights === 1 ? "night" : "nights"} × ${formatNpr(rate.amountMinor)}`;
  const errorText = preference.fromDate || preference.toDate ? result.error : undefined;

  return (
    <>
      <DetailLayout summary={<CommerceSummary title="Stay estimate" disclosure={stayExampleNotice}
        price={<><CommercePrice rate={unit} total={selection?.totalMinor} calculation={calculation} totalLabel="Example stay total" />
          {errorText && <p className="text-label text-muted-foreground">{errorText}</p>}</>}
        href={!selection && !errorText ? "#rooms" : undefined}
        action={selection || errorText
          ? <Button className="h-touch w-full" type="button" onClick={openReview}>{selection ? "Review example stay" : "View rooms"}</Button>
          : "View rooms"} />}>
        {intro}
        <section id="rooms" data-slot="detail-selection" tabIndex={-1} aria-labelledby="stay-rooms-title" className="space-y-4 border-t pt-5">
          <h2 id="stay-rooms-title" className="text-section font-title">Rooms and rates</h2>
          <div className="grid gap-2 rounded-xl bg-muted p-3 sm:grid-cols-2 sm:p-4">
            <StayDateField preference={preference} onChange={update} />
            <StayGuestField preference={preference} onChange={update} />
          </div>
          <div className="space-y-3">
            <fieldset className="min-w-0 space-y-2">
              <legend className="sr-only">Room type</legend>
              {property.rooms.map((option) => (
                <label key={option.id} className="flex min-h-touch cursor-pointer flex-wrap items-center gap-3 rounded-lg border bg-card p-3 has-checked:border-selected-border has-checked:bg-selected">
                  <input type="radio" name={`${id}-room`} value={option.id} checked={option.id === room.id} className="size-4 accent-primary"
                    onChange={() => update(preference, option.id, option.rates[0].id)} />
                  {option.photos?.[0] ? <div className="relative aspect-[4/3] w-24 overflow-hidden rounded-md"><CardImage media={option.photos[0]} sizes="96px" /></div>
                    : <BedDouble aria-hidden className="size-5 shrink-0 text-link" />}
                  <span className="min-w-0">
                    <span className="block text-card-title font-semibold">{option.name}</span>
                    <span className="flex flex-wrap items-center gap-1 text-label text-muted-foreground">
                      <Users aria-hidden className="size-4" /> Up to {option.maxAdults} adults per room{option.beds && ` · ${option.beds}`}
                    </span>
                    {option.facilities?.length ? <span className="block text-meta text-muted-foreground">{option.facilities.join(" · ")}</span> : null}
                  </span>
                </label>
              ))}
            </fieldset>
            <fieldset className="min-w-0">
              <legend className="mb-2 text-label font-semibold">Rate plan</legend>
              <div className="grid gap-2">
                {room.rates.map((option) => (
                  <PackageOffer key={option.id} nameId={`${id}-${option.id}`} name={option.name}
                    terms={option.meal === "breakfast" && option.name.toLowerCase() !== "breakfast included" ? "Breakfast included" : undefined}
                    selected={option.id === rate.id} price={{ amountMinor: option.amountMinor, unit: "room per night" }}
                    control={<label className="inline-flex min-h-touch items-center gap-2 px-2 text-label font-semibold">
                      <input type="radio" name={`${id}-rate`} value={option.id} checked={option.id === rate.id}
                        aria-labelledby={`${id}-${option.id}`} className="size-4 accent-primary"
                        onChange={() => update(preference, room.id, option.id)} />
                      {option.meal === "breakfast" && <Coffee className="size-4 text-link" aria-hidden />}
                      {option.id === rate.id ? "Selected" : "Select"}
                    </label>}
                    details={<p>{option.cancellation ?? missingPolicies}</p>} />
                ))}
              </div>
            </fieldset>
          </div>
          {attemptedReview && result.error && <p ref={issueRef} tabIndex={-1} role="alert" className="field-error scroll-mb-24">{result.error}</p>}
        </section>
        {children}
      </DetailLayout>
      <MobileCommerceAction label="Mobile stay action" href={selection ? undefined : "#rooms"}
        price={<MobileRate rate={unit} total={selection?.totalMinor} label="Example stay total" />}
        action={selection ? <Button className="h-touch shrink-0" type="button" onClick={openReview}>Review stay</Button> : "View rooms"} />
      <SelectionReview review={review} ready={Boolean(selection)} title="Review your example stay" disclosure={stayExampleNotice} back="Back to room options">
        {selection && <StayReview property={property} room={room} rate={rate} selection={selection} />}
      </SelectionReview>
    </>
  );
}
