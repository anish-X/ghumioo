"use client";

import { useRef, useState, type ReactNode } from "react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import type { PriceDisplayProps } from "@/components/marketplace/listing-cards";
import { experiencePreferenceHref, experienceTotalMinor, experienceTravelDay, isExperienceTravelDate, type ExperiencePreference } from "@/features/catalogue/experiences/packages";
import type { ExperiencePackage } from "@/features/catalogue/experiences/types";
import { formatNpr } from "@/lib/money";
import { CommercePrice, CommerceSummary, exampleBookingStatus as availability, MobileCommerceAction, MobileRate } from "./commerce-summary";

import { ReviewFields, ReviewTotal, SelectionReview, useSelectionReview } from "./selection-review";

const dateLabel = new Intl.DateTimeFormat("en-GB", { dateStyle: "medium", timeZone: "Asia/Kathmandu" });

export function ExperienceSelection({ sample, title, duration, initial, adjusted, today, canonical, terms, intro, offer, children }: {
  sample: ExperiencePackage;
  title: string;
  duration: string;
  initial: ExperiencePreference;
  adjusted: boolean;
  today: string;
  intro: ReactNode;
  canonical: string;
  terms: string;
  offer: ReactNode;
  children: ReactNode;
}) {
  const [date, setDate] = useState(initial.date);
  const [guests, setGuests] = useState(initial.guests);
  const [reviewAttempted, setReviewAttempted] = useState(false);
  const [earliest, setEarliest] = useState(today);
  const review = useSelectionReview();
  const dateInput = useRef<HTMLInputElement>(null);
  const validDate = isExperienceTravelDate(date, earliest);
  const invalidDate = (reviewAttempted || Boolean(date)) && !validDate;
  const amount = experienceTotalMinor(sample, guests);
  const total = amount === null ? "Unavailable" : formatNpr(amount);
  const ready = validDate && amount !== null;
  const rate: PriceDisplayProps = { amountMinor: sample.amountMinor, unit: "guest" };
  const calculation = `${guests} × ${formatNpr(sample.amountMinor)} per guest`;

  function update(next: ExperiencePreference) {
    setDate(next.date);
    setGuests(next.guests);
    const date = isExperienceTravelDate(next.date) ? next.date : "";
    window.history.replaceState(null, "", `${experiencePreferenceHref(canonical, { ...next, date })}${window.location.hash}`);
  }

  function openReview(event: React.MouseEvent<HTMLButtonElement>) {
    const now = experienceTravelDay();
    setEarliest(now);
    if (isExperienceTravelDate(date, now) && amount !== null) {
      review.show(event);
      return;
    }
    setReviewAttempted(true);
    dateInput.current?.focus();
  }

  const planner = (
    <aside id="plan" tabIndex={-1} aria-labelledby="plan-title"
      data-slot="detail-selection" className="space-y-4 rounded-xl bg-muted p-4 sm:p-5">
      <h3 id="plan-title" className="text-card-title font-semibold">Plan your visit</h3>
      {adjusted && <p className="text-label text-muted-foreground">Some preferences in this link were invalid. Review your date and participant count.</p>}
      <div className="grid items-start gap-3 sm:grid-cols-2">
        <div className="grid min-w-0 gap-1.5">
          <label htmlFor="tour-date" className="field-label">Preferred date</label>
          <Input ref={dateInput} id="tour-date" name="date" type="date" min={earliest} value={date}
            className="h-touch min-w-0 text-base" aria-invalid={invalidDate || undefined}
            aria-describedby={invalidDate ? "tour-date-help tour-date-error" : "tour-date-help"}
            onChange={(event) => update({ date: event.currentTarget.value, guests })} />
          <p id="tour-date-help" className="text-meta text-muted-foreground">Availability requires confirmation from the operator.</p>
          {invalidDate && <p id="tour-date-error" role="status" className="field-error">Choose today or a future date in Nepal.</p>}
        </div>
        <div className="grid gap-1.5">
          <label htmlFor="tour-guests" className="field-label">Participants</label>
          <select id="tour-guests" name="guests" className="form-control h-touch w-full text-base"
            value={guests} onChange={(event) => {
              const next = Number(event.currentTarget.value);
              if (experienceTotalMinor(sample, next) !== null) update({ date, guests: next });
            }}>
            {Array.from({ length: sample.maxGuests }, (_, index) => index + 1).map((count) => (
              <option key={count} value={count}>{count} {count === 1 ? "guest" : "guests"}</option>
            ))}
          </select>
        </div>
      </div>
      <div className="space-y-2 border-t pt-3">
        <p className="flex flex-wrap justify-between gap-x-2 text-label" aria-live="polite">
          <span>Example total</span><strong className="text-card-title tabular-nums">{total}</strong>
        </p>
        <p className="text-meta text-muted-foreground">{availability}</p>
      </div>
      <Button type="button" className="h-touch w-full sm:w-auto" onClick={openReview}>Review selection</Button>
    </aside>
  );

  return (
    <>
      <div className="grid items-start gap-y-6 lg:grid-cols-[minmax(0,1fr)_18.75rem] lg:gap-x-8">
        <div className="min-w-0 space-y-6">
          {intro}
          <section id="package-title" tabIndex={-1} aria-labelledby="tour-packages-heading" className="scroll-mt-16 space-y-4 border-t pt-6">
            <h2 id="tour-packages-heading" className="text-section font-semibold">Package options</h2>
            {offer}
            {planner}
          </section>
          {children}
        </div>
        <CommerceSummary title="Experience summary" titleId="experience-summary-title"
          href={ready ? undefined : "#package-title"}
          action={ready ? <Button className="h-touch w-full" onClick={openReview}>Review experience</Button> : "See package options"}
          price={<>
            <CommercePrice rate={rate} total={ready ? amount : undefined} calculation={calculation} />
            {!ready && guests > 1 && <p className="text-meta text-muted-foreground">Party estimate <strong>{total}</strong></p>}
          </>} />
      </div>
      <MobileCommerceAction label="Mobile planning action" href={ready ? undefined : "#plan"}
        price={<MobileRate rate={rate} total={ready ? amount ?? undefined : undefined}
          partyEstimate={guests > 1 ? amount ?? undefined : undefined} />}
        action={ready ? <Button className="h-touch shrink-0" onClick={openReview}>Review experience</Button> : "Plan your visit"} />
      <SelectionReview review={review} ready={ready} title="Review your example experience" disclosure={availability}>
        <ReviewFields fields={[
          ["Experience", title], ["Package", sample.name],
          ["Preferred date", validDate ? dateLabel.format(new Date(`${date}T00:00:00Z`)) : ""],
          ["Duration", duration], ["Group type", sample.groupType], ["Participants", calculation],
        ]} />
        {amount !== null && <ReviewTotal amount={amount} />}
        <p className="text-label text-muted-foreground">{terms}</p>
      </SelectionReview>
    </>
  );
}
