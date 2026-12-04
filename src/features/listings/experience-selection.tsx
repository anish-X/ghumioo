"use client";

import { useRef, useState, type ReactNode } from "react";
import { Button } from "@/components/ui/button";
import { Dialog, DialogClose, DialogContent, DialogDescription, DialogHeader, DialogTitle, DialogTrigger } from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { PriceDisplay } from "@/components/marketplace/listing-cards";
import { experienceTotalMinor, experienceTravelDay, isExperienceTravelDate, type ExperiencePreference } from "@/features/catalogue/experiences/packages";
import type { ExperiencePackage } from "@/features/catalogue/experiences/types";
import { formatNpr } from "@/lib/money";

const availability = "Live availability and booking are unavailable for this example.";
const dateLabel = new Intl.DateTimeFormat("en-GB", { dateStyle: "medium", timeZone: "Asia/Kathmandu" });

export function ExperienceSelection({ sample, title, duration, initial, adjusted, today, intro, children }: {
  sample: ExperiencePackage;
  title: string;
  duration: string;
  initial: ExperiencePreference;
  adjusted: boolean;
  today: string;
  intro: ReactNode;
  children: ReactNode;
}) {
  const [date, setDate] = useState(initial.date);
  const [guests, setGuests] = useState(initial.guests);
  const [reviewAttempted, setReviewAttempted] = useState(false);
  const [earliest, setEarliest] = useState(today);
  const dateInput = useRef<HTMLInputElement>(null);
  const validDate = isExperienceTravelDate(date, earliest);
  const invalidDate = (reviewAttempted || Boolean(date)) && !validDate;
  const amount = experienceTotalMinor(sample, guests);
  const total = amount === null ? "Unavailable" : formatNpr(amount);

  return (
    <>
      <div className="grid items-start gap-y-7 lg:grid-cols-[minmax(0,1fr)_var(--container-booking-rail)] lg:gap-x-8">
        <div className="min-w-0 space-y-7 lg:col-start-1 lg:row-start-1">{intro}</div>
        <aside id="plan" tabIndex={-1} aria-labelledby="plan-title"
          className="scroll-mt-4 space-y-4 rounded-xl border bg-card p-4 sm:p-5 lg:sticky lg:top-4 lg:col-start-2 lg:row-span-2 lg:row-start-1">
          <div className="space-y-1">
            <h2 id="plan-title" className="text-section font-title">Plan your visit</h2>
            <p className="text-label font-semibold">{sample.name}</p>
            <PriceDisplay amountMinor={sample.amountMinor} unit="guest" />
          </div>
          {adjusted && <p className="text-label text-muted-foreground">Some preferences in this link were invalid. Review your date and participant count.</p>}
          <div className="grid gap-3">
            <div className="grid min-w-0 gap-1.5">
              <label htmlFor="tour-date" className="field-label">Preferred date</label>
              <Input ref={dateInput} id="tour-date" name="date" type="date" min={earliest} value={date}
                className="min-w-0 text-base" aria-invalid={invalidDate || undefined}
                aria-describedby={invalidDate ? "tour-date-help tour-date-error" : "tour-date-help"}
                onChange={(event) => setDate(event.currentTarget.value)} />
              <p id="tour-date-help" className="text-meta text-muted-foreground">Availability requires confirmation from the operator.</p>
              {invalidDate && <p id="tour-date-error" role="status" className="field-error">Choose today or a future date in Nepal.</p>}
            </div>
            <div className="grid gap-1.5">
              <label htmlFor="tour-guests" className="field-label">Participants</label>
              <select id="tour-guests" name="guests" className="form-control h-touch w-full text-base"
                value={guests} onChange={(event) => {
                  const next = Number(event.currentTarget.value);
                  if (experienceTotalMinor(sample, next) !== null) setGuests(next);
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
          <Dialog>
            <DialogTrigger asChild>
              <Button type="button" className="h-touch w-full" onClick={(event) => {
                const now = experienceTravelDay();
                setEarliest(now);
                if (isExperienceTravelDate(date, now) && amount !== null) return;
                event.preventDefault();
                setReviewAttempted(true);
                dateInput.current?.focus();
              }}>Review selection</Button>
            </DialogTrigger>
            <DialogContent>
              <DialogHeader>
                <DialogTitle>Review your example experience</DialogTitle>
                <DialogDescription>{availability}</DialogDescription>
              </DialogHeader>
              <dl className="grid gap-3 text-label">
                <div><dt className="text-muted-foreground">Experience</dt><dd className="font-semibold">{title}</dd></div>
                <div><dt className="text-muted-foreground">Package</dt><dd>{sample.name}</dd></div>
                <div className="flex flex-wrap justify-between gap-x-3"><dt>Preferred date</dt>
                  <dd>{validDate && dateLabel.format(new Date(`${date}T00:00:00Z`))}</dd></div>
                <div className="flex flex-wrap justify-between gap-x-3"><dt>Duration</dt><dd>{duration}</dd></div>
                {sample.groupType && <div className="flex flex-wrap justify-between gap-x-3 capitalize"><dt>Group type</dt><dd>{sample.groupType}</dd></div>}
                <div className="flex flex-wrap justify-between gap-x-3"><dt>Participants</dt>
                  <dd>{guests} × {formatNpr(sample.amountMinor)} per guest</dd></div>
                <div className="flex flex-wrap justify-between gap-x-3 border-t pt-3 font-semibold">
                  <dt>Example total</dt><dd className="tabular-nums">{total}</dd>
                </div>
              </dl>
              <DialogClose asChild><Button type="button" variant="outline" className="justify-self-start">Back to selection</Button></DialogClose>
            </DialogContent>
          </Dialog>
        </aside>
        <div className="min-w-0 space-y-7 lg:col-start-1 lg:row-start-2">{children}</div>
      </div>
      <div role="group" aria-label="Mobile planning action"
        className="sticky bottom-0 z-(--layer-sticky) -mx-(--page-gutter) mt-8 flex items-center justify-between gap-3 border-t bg-background px-(--page-gutter) pt-2 pb-[max(0.5rem,env(safe-area-inset-bottom))] shadow-sticky lg:hidden">
        <div>
          <p className="text-meta text-muted-foreground">Example total</p>
          <strong className="text-card-title tabular-nums">{total}</strong>
        </div>
        <Button asChild><a href="#plan">Plan your visit</a></Button>
      </div>
    </>
  );
}
