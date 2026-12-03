"use client";

import { useState, type ReactNode } from "react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { PriceDisplay } from "@/components/marketplace/listing-cards";
import { isExperienceTravelDate } from "@/features/catalogue/experiences/search";
import type { TourListing } from "@/server/listings/catalogue";

const money = new Intl.NumberFormat("en-IN", { style: "currency", currency: "NPR", currencyDisplay: "code", minimumFractionDigits: 0, maximumFractionDigits: 2 });

export function TourPlanning({ sample, children }: { sample: TourListing["package"]; children: ReactNode }) {
  const [date, setDate] = useState("");
  const [guests, setGuests] = useState(1);
  const [invalidDate, setInvalidDate] = useState(false);
  const total = money.format((sample.amountMinor * guests) / 100);

  return (
    <>
      <div className="grid items-start gap-8 lg:grid-cols-[minmax(0,1fr)_20rem]">
        <div className="min-w-0 space-y-8">{children}</div>
        <aside id="plan" tabIndex={-1} aria-labelledby="plan-title"
          className="scroll-mt-4 space-y-4 rounded-xl border bg-card p-4 sm:p-5 lg:sticky lg:top-4">
          <div className="space-y-1">
            <h2 id="plan-title" className="text-section font-title">Plan your visit</h2>
            <p className="text-label text-muted-foreground">{sample.name}</p>
            <PriceDisplay amountMinor={sample.amountMinor} unit="guest" />
          </div>
          <div className="grid gap-3">
            <div className="grid gap-1.5">
              <label htmlFor="tour-date" className="field-label">Preferred date</label>
              <Input id="tour-date" type="date" value={date} aria-invalid={invalidDate || undefined}
                aria-describedby={invalidDate ? "tour-date-error" : undefined}
                onChange={(event) => {
                  const value = event.currentTarget.value;
                  setDate(value);
                  setInvalidDate(Boolean(value && !isExperienceTravelDate(value)));
                }} />
              {invalidDate && <p id="tour-date-error" role="status" className="field-error">Choose today or a future date in Nepal.</p>}
            </div>
            <div className="grid gap-1.5">
              <label htmlFor="tour-guests" className="field-label">Participants</label>
              <select id="tour-guests" className="form-control h-touch w-full"
                value={guests} onChange={(event) => setGuests(Number(event.currentTarget.value))}>
                {Array.from({ length: sample.maxGuests }, (_, index) => index + 1).map((count) => (
                  <option key={count} value={count}>{count} {count === 1 ? "guest" : "guests"}</option>
                ))}
              </select>
            </div>
          </div>
          <div className="space-y-1 border-t pt-3">
            <p className="flex flex-wrap justify-between gap-x-2 text-label" aria-live="polite">
              <span>Example total</span><strong>{total}</strong>
            </p>
            <p className="text-meta text-muted-foreground">Planning estimate only. Live availability and booking are unavailable for this example.</p>
          </div>
        </aside>
      </div>
      <div role="group" aria-label="Mobile planning action"
        className="sticky bottom-0 z-(--layer-sticky) -mx-(--page-gutter) mt-8 flex items-center justify-between gap-3 border-t bg-background px-(--page-gutter) pt-2 pb-[max(0.5rem,env(safe-area-inset-bottom))] shadow-sticky lg:hidden">
        <div>
          <p className="text-meta text-muted-foreground">Example total</p>
          <strong className="text-card-title">{total}</strong>
        </div>
        <Button asChild><a href="#plan">Plan your visit</a></Button>
      </div>
    </>
  );
}
