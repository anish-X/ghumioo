"use client";

import { useId, useRef, useState, type MouseEvent } from "react";
import { BedDouble, Coffee, Users } from "lucide-react";
import { CardImage } from "@/components/marketplace/card-image";
import { PriceDisplay } from "@/components/marketplace/listing-cards";
import { Button } from "@/components/ui/button";
import { Dialog, DialogClose, DialogContent, DialogDescription, DialogHeader, DialogTitle } from "@/components/ui/dialog";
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
      <DialogHeader>
        <DialogTitle>Review your example stay</DialogTitle>
        <DialogDescription>{stayExampleNotice}</DialogDescription>
      </DialogHeader>
      <dl className="grid grid-cols-2 gap-x-3 gap-y-4 text-label">
        <div className="col-span-2"><dt className="text-muted-foreground">Property</dt><dd className="font-semibold">{property.name}</dd></div>
        <div><dt className="text-muted-foreground">Room</dt><dd className="font-semibold">{room.name}</dd></div>
        <div><dt className="text-muted-foreground">Rate plan</dt><dd className="font-semibold">{rate.name}</dd></div>
        <div><dt className="text-muted-foreground">Check-in</dt><dd className="font-semibold">{formatStayDate(selection.fromDate)}</dd></div>
        <div><dt className="text-muted-foreground">Check-out</dt><dd className="font-semibold">{formatStayDate(selection.toDate)}</dd></div>
        <div><dt className="text-muted-foreground">Length of stay</dt><dd className="font-semibold">{nights} {nights === 1 ? "night" : "nights"}</dd></div>
        <div><dt className="text-muted-foreground">Rooms and guests</dt><dd className="font-semibold">{rooms} {rooms === 1 ? "room" : "rooms"}, {adults} {adults === 1 ? "adult" : "adults"}</dd></div>
        {rooms > 1 && <div className="col-span-2"><dt className="text-muted-foreground">Example room allocation</dt>
          <dd>{selection.adultAllocation.map((count, index) => `Room ${index + 1}: ${count} ${count === 1 ? "adult" : "adults"}`).join(" · ")}</dd>
        </div>}
      </dl>
      <div className="flex flex-wrap justify-between gap-2 rounded-lg bg-muted p-3 text-label">
        <div><p className="text-muted-foreground">Nightly rate</p><PriceDisplay amountMinor={rate.amountMinor} unit="room per night" /></div>
        <div><p className="text-muted-foreground">Example stay total</p><p className="text-card-title font-bold tabular-nums">{formatNpr(selection.totalMinor)}</p></div>
      </div>
      <p className="text-meta text-muted-foreground">{rate.cancellation ?? missingPolicies}</p>
      <DialogClose asChild><Button type="button" variant="outline" className="justify-self-end">Back to room options</Button></DialogClose>
    </>
  );
}

export function StayPlanner({ property, canonical, initial, initialRoomId, initialRateId }: {
  property: StayProperty; canonical: string; initial: StayCriteria; initialRoomId: string; initialRateId: string;
}) {
  const [preference, setPreference] = useState<StayPreference>(initial);
  const [choice, setChoice] = useState({ roomId: initialRoomId, rateId: initialRateId });
  const [reviewOpen, setReviewOpen] = useState(false);
  const [attemptedReview, setAttemptedReview] = useState(false);
  const opener = useRef<HTMLButtonElement>(null);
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
      return;
    }
    opener.current = event.currentTarget;
    setReviewOpen(true);
  }

  return (
    <section id="rooms" aria-labelledby="stay-rooms-title" className="scroll-mt-4 space-y-4 border-t pt-6">
      <h2 id="stay-rooms-title" className="text-section font-title">Rooms and rates</h2>
      <div className="grid min-w-0 gap-4 lg:grid-cols-[minmax(0,1fr)_19rem] lg:gap-6">
        <div className="min-w-0 space-y-4">
          <div className="grid gap-2 rounded-xl border p-3 sm:grid-cols-2">
            <StayDateField preference={preference} onChange={update} />
            <StayGuestField preference={preference} onChange={update} />
          </div>
          <div className="overflow-hidden rounded-xl border">
            <fieldset className="min-w-0 space-y-2 p-3 sm:p-4">
              <legend className="sr-only">Room type</legend>
              {property.rooms.map((option) => (
                <label key={option.id} className="flex min-h-touch cursor-pointer flex-wrap items-center gap-3 rounded-lg border border-transparent bg-muted p-3 has-checked:border-primary">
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
            <fieldset className="min-w-0 bg-card px-3 pb-3 sm:px-4 sm:pb-4">
              <legend className="mb-2 text-label font-semibold">Rate plan</legend>
              <div className="grid gap-2">
                {room.rates.map((option) => (
                  <label key={option.id} className="flex min-h-touch cursor-pointer flex-wrap items-center justify-between gap-3 rounded-lg border p-3 has-checked:border-primary">
                    <span className="flex items-center gap-2">
                      <input type="radio" name={`${id}-rate`} value={option.id} checked={option.id === rate.id} className="size-4 accent-primary"
                        onChange={() => update(preference, room.id, option.id)} />
                      {option.meal === "breakfast" && <Coffee className="size-4 text-link" aria-hidden />}
                      <span className="text-label font-semibold">{option.name}</span>
                    </span>
                    <PriceDisplay amountMinor={option.amountMinor} unit="room per night" />
                  </label>
                ))}
              </div>
            </fieldset>
          </div>
        </div>

        <aside aria-label="Stay estimate" className="space-y-3 rounded-xl border bg-muted p-4 lg:sticky lg:top-4 lg:self-start">
          <h3 className="text-card-title font-title">Your stay estimate</h3>
          <div aria-live="polite">
            {selection ? (
              <>
                <p className="text-label text-muted-foreground">{selection.rooms} {selection.rooms === 1 ? "room" : "rooms"} × {selection.nights} {selection.nights === 1 ? "night" : "nights"}</p>
                <p className="mt-1 text-xl font-bold tabular-nums">{formatNpr(selection.totalMinor)}</p>
                <p className="text-meta text-muted-foreground">Example stay total</p>
              </>
            ) : (
              <>
                <PriceDisplay amountMinor={rate.amountMinor} unit="room per night" />
                <p className="mt-2 text-label text-muted-foreground">{result.error}</p>
              </>
            )}
          </div>
          <Button className={selection ? "hidden w-full sm:inline-flex" : "w-full"} type="button" onClick={openReview}>Review example stay</Button>
          {attemptedReview && result.error && <p role="alert" className="sr-only">{result.error}</p>}
        </aside>
      </div>

      <div role="group" aria-label="Mobile stay action" className="fixed inset-x-0 bottom-0 z-(--layer-sticky) flex min-h-16 items-center justify-between gap-2 border-t bg-background px-4 pt-2 pb-[max(0.5rem,env(safe-area-inset-bottom))] sm:hidden">
        <div className="min-w-0 text-meta text-muted-foreground">
          {selection ? <><strong className="block text-card-title text-foreground tabular-nums">{formatNpr(selection.totalMinor)}</strong>Example stay total</>
            : <PriceDisplay amountMinor={rate.amountMinor} unit="room per night" />}
        </div>
        {selection ? <Button className="shrink-0" type="button" onClick={openReview}>Review stay</Button>
          : <Button className="shrink-0" asChild><a href="#rooms">Choose rooms</a></Button>}
      </div>

      <Dialog open={reviewOpen && Boolean(selection)} onOpenChange={setReviewOpen}>
        {selection && (
          <DialogContent className="overscroll-contain" onCloseAutoFocus={(event) => {
            event.preventDefault();
            opener.current?.focus();
          }}>
            <StayReview property={property} room={room} rate={rate} selection={selection} />
          </DialogContent>
        )}
      </Dialog>
    </section>
  );
}
