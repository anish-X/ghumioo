"use client";

import { useId, useRef, useState, type ReactNode } from "react";
import { CalendarDays, Check, Minus, Plus } from "lucide-react";
import { format, parseISO } from "date-fns";
import { DateSelector } from "@/components/search/date-and-guest-selectors";
import { Button } from "@/components/ui/button";
import type { PriceDisplayProps } from "@/components/marketplace/listing-cards";
import { ticketPreferenceHref, validPackageQuantity, type TicketPackage, type TicketPreference, type TicketSchedule } from "@/features/catalogue/tickets/packages";
import { ticketToday, validTicketDate } from "@/features/catalogue/tickets/search";
import { formatNpr } from "@/lib/money";
import { cn } from "@/lib/utils";

import { CommercePrice, CommerceSummary, exampleBookingStatus as bookingStatus, MobileCommerceAction, MobileRate } from "./commerce-summary";
import { PackageOffer } from "./package-offer";
import { ReviewFields, ReviewTotal, SelectionReview, useSelectionReview } from "./selection-review";

const dateLabel = new Intl.DateTimeFormat("en-GB", { dateStyle: "medium", timeZone: "Asia/Kathmandu" });
const sectionClass = "scroll-mt-16 space-y-4 rounded-sm border-t py-5 sm:py-6";

function TicketTerms({ ticket }: { ticket: TicketPackage }) {
  return (
    <section id="entry-terms" tabIndex={-1} aria-labelledby="entry-terms-title" className={sectionClass}>
      <h2 id="entry-terms-title" className="text-section font-title">Entry and terms</h2>
      <dl className="space-y-4 text-label">
        <div>
          <dt className="mb-1 font-semibold">Admission validity</dt>
          <dd>{ticket.validity}.{!ticket.scheduleDescription && ` ${ticket.title}.`}</dd>
        </div>
        {ticket.inclusions?.length ? (
          <div>
            <dt className="mb-1 font-semibold">What’s included</dt>
            <dd><ul className="list-disc space-y-1 pl-5">{ticket.inclusions.map((term) => <li key={term}>{term}</li>)}</ul></dd>
          </div>
        ) : null}
        {ticket.exclusions?.length ? (
          <div>
            <dt className="mb-1 font-semibold">What’s excluded</dt>
            <dd><ul className="list-disc space-y-1 pl-5">{ticket.exclusions.map((term) => <li key={term}>{term}</li>)}</ul></dd>
          </div>
        ) : null}
        <div>
          <dt className="mb-1 font-semibold">Eligibility and entry requirements</dt>
          <dd>{ticket.eligibility ?? "Check eligibility and required documents with the venue."}</dd>
        </div>
        <div>
          <dt className="mb-1 font-semibold">Important information</dt>
          <dd>{ticket.importantInformation}</dd>
        </div>
        {ticket.cancellation && (
          <div>
            <dt className="mb-1 font-semibold">Cancellation</dt>
            <dd>{ticket.cancellation}</dd>
          </div>
        )}
      </dl>
    </section>
  );
}

export function TicketSelection({ packages, schedule, initial, adjusted, title, canonical, intro, children }: {
  packages: readonly [TicketPackage, ...TicketPackage[]];
  schedule?: TicketSchedule;
  title: string;
  canonical: string;
  initial: TicketPreference;
  adjusted: boolean;
  intro: ReactNode;
  children: ReactNode;
}) {
  const packageGroupId = useId();
  const [selection, setSelection] = useState(initial);
  const [touched, setTouched] = useState(initial.quantity > packages[0].quantity.min || initial.packageId !== packages[0].id);
  const errorRef = useRef<HTMLParagraphElement>(null);
  const review = useSelectionReview();
  const [showDateError, setShowDateError] = useState(false);
  const [showAdjustment, setShowAdjustment] = useState(adjusted);
  const selectedPackage = packages.find(({ id }) => id === selection.packageId);
  const ticket = selectedPackage ?? packages[0];
  const { date, quantity } = selection;
  const today = ticketToday();
  const validDate = schedule ? date === "" : Boolean(date) && validTicketDate(date);
  const validSelection = Boolean(selectedPackage) && validPackageQuantity(ticket.quantity, quantity);
  const amount = ticket.price.amountMinor * quantity;
  const rate: PriceDisplayProps = { amountMinor: ticket.price.amountMinor, unit: "ticket" };
  const ticketCharge = `${quantity} × ${formatNpr(ticket.price.amountMinor)}`;
  const calculation = <><span>{ticketCharge}</span> per ticket</>;
  const ready = validDate && validSelection;
  const reviewFromSummary = ready && (!schedule || touched);

  function update(next: TicketPreference) {
    setSelection(next);
    const href = ticketPreferenceHref(canonical, { ...next, packageId: next.packageId === packages[0].id ? undefined : next.packageId });
    window.history.replaceState(null, "", `${href}${window.location.hash}`);
  }

  function updatePackage(packageId: string) {
    const next = packages.find(({ id }) => id === packageId);
    if (!next) return;
    setTouched(true);
    update({ ...selection, packageId, quantity: validPackageQuantity(next.quantity, quantity) ? quantity : next.quantity.min });
  }

  function updateQuantity(delta: number) {
    const next = quantity + delta;
    if (!validPackageQuantity(ticket.quantity, next)) return;
    setTouched(true);
    update({ ...selection, quantity: next });
  }

  function resetSelection() {
    update({ packageId: packages[0].id, date: "", quantity: packages[0].quantity.min });
    setTouched(false);
    setShowDateError(false);
    setShowAdjustment(false);
  }

  function openReview(event: React.MouseEvent<HTMLButtonElement>) {
    if (ready) {
      review.show(event);
      return;
    }
    setShowDateError(true);
    requestAnimationFrame(() => errorRef.current?.focus());
  }

  return (
    <>
      <div className="grid items-start gap-x-8 lg:grid-cols-[minmax(0,1fr)_var(--container-booking-rail)]">
        <div className="min-w-0">
          {intro}
          <section data-slot="detail-selection" id="packages" tabIndex={-1} aria-labelledby="packages-title" className={sectionClass}>
            <h2 id="packages-title" className="text-section font-title">Package options</h2>
            {showAdjustment && <p role="status" className="rounded-lg bg-warning-surface p-3 text-label text-warning">
              {schedule ? "This link included an unsupported date, package or quantity. Review the ticket example below."
                : "Some preferences in this link were invalid. Review the date, package and quantity below."}
            </p>}
            <fieldset className="grid min-w-0 gap-2">
                <legend className="sr-only">Ticket package</legend>
                {packages.map((option, index) => {
                  const checked = option.id === selection.packageId;
                  const nameId = `${packageGroupId}-${index}`;
                  return <PackageOffer key={option.id} nameId={nameId} name={option.title}
                    terms={[...new Set([option.category === option.title ? option.scheduleDescription : option.category, option.validity])].filter(Boolean).join(" · ")} selected={checked}
                    price={{ amountMinor: option.price.amountMinor, unit: "ticket" }}
                    control={<label className="inline-flex cursor-pointer items-center">
                      <input type="radio" name={packageGroupId} value={option.id} checked={checked} aria-labelledby={nameId}
                        className="peer sr-only" onChange={() => updatePackage(option.id)} />
                      <span className={cn(
                        "inline-flex min-h-touch items-center gap-1.5 rounded-md border border-primary px-3 text-label font-semibold text-primary peer-focus-visible:outline-2 peer-focus-visible:outline-offset-2 peer-focus-visible:outline-ring",
                        checked ? "bg-primary text-primary-foreground" : "bg-card hover:bg-selected",
                      )}>{checked && <Check aria-hidden className="size-4" />}{checked ? "Selected" : "Select"}</span>
                    </label>}
                    details={<>
                      <p>{option.importantInformation}</p>
                      {option.inclusions?.length ? <ul className="mt-2 list-disc space-y-1 pl-5">
                        {option.inclusions.map((term) => <li key={term}>{term}</li>)}
                      </ul> : null}
                      {option.exclusions?.length ? <p className="mt-2">Exclusions: {option.exclusions.join(", ")}</p> : null}
                    </>} />;
                })}
              </fieldset>
            <div className="space-y-4 rounded-xl bg-muted p-3 sm:p-5">
              {schedule ? (
                <div className="space-y-1 rounded-lg border bg-background p-3">
                  <p className="field-label">{schedule.label}</p>
                  <p className="text-label">{ticket.scheduleDescription}</p>
                  <p className="text-meta text-muted-foreground">{schedule.unavailable}</p>
                </div>
              ) : <div className="space-y-2">
                <DateSelector label="Preferred visit date" value={date ? parseISO(date) : undefined} earliest={parseISO(today)}
                  compact onChange={(next) => {
                    update({ ...selection, date: next ? format(next, "yyyy-MM-dd") : "" });
                    setShowDateError(false);
                  }} />
                {showDateError && <p ref={errorRef} role="alert" tabIndex={-1} className="field-error scroll-mb-24">Choose today or a future date in Nepal to review your tickets.</p>}
                <p className="text-meta text-muted-foreground">Your date is a planning preference. Availability and entry times require venue confirmation.</p>
              </div>}
              <div className="flex flex-wrap items-center justify-between gap-2 border-t pt-4" role="group" aria-label="Ticket quantity">
                <div>
                  <p className="text-label font-semibold">{ticket.category}</p>
                  <p className="text-meta text-muted-foreground">{formatNpr(ticket.price.amountMinor)} per ticket</p>
                </div>
                <div className="flex items-center gap-2">
                  <Button type="button" size="icon-sm" className="size-11" variant="outline" aria-label="Remove one ticket" disabled={quantity <= ticket.quantity.min}
                    onClick={() => updateQuantity(-1)}><Minus aria-hidden /></Button>
                  <output className="min-w-6 text-center tabular-nums" aria-label="Selected ticket quantity">{quantity}</output>
                  <Button type="button" size="icon-sm" className="size-11" variant="outline" aria-label="Add one ticket" disabled={quantity >= ticket.quantity.max}
                    onClick={() => updateQuantity(1)}><Plus aria-hidden /></Button>
                </div>
              </div>
              {!schedule && <p className="flex flex-wrap items-baseline justify-between gap-x-3 border-t pt-3 text-label" aria-live="polite">
                Example total <strong className="text-price tabular-nums">{formatNpr(amount)}</strong>
              </p>}
              <div className={cn("flex flex-wrap items-center justify-between gap-x-3 gap-y-2", schedule && "border-t pt-4")}>
                <Button type="button" variant="link" className="h-touch px-0 text-label" onClick={resetSelection}>Reset selection</Button>
                <Button type="button" className="h-touch" disabled={!validSelection} onClick={openReview}>{ready ? "Review selection" : "Choose visit date"}</Button>
              </div>
            </div>
          </section>
          <TicketTerms ticket={ticket} />
          {children}
        </div>
        <CommerceSummary title="Ticket summary" titleId="ticket-summary-title"
          href={reviewFromSummary ? undefined : "#packages"}
          action={reviewFromSummary ? <Button className="h-touch w-full" onClick={openReview}>Review tickets</Button> : "Choose tickets"}
          price={<>
            <CommercePrice rate={rate} total={reviewFromSummary ? amount : undefined} calculation={calculation} />
            {!ready && quantity > 1 && <p className="text-meta text-muted-foreground">Ticket estimate <strong>{formatNpr(amount)}</strong></p>}
          </>} />
      </div>
      <MobileCommerceAction label="Mobile ticket summary" href={reviewFromSummary ? undefined : "#packages"}
        price={<MobileRate rate={rate} total={(ready && (!schedule || touched)) || quantity > 1 ? amount : undefined} label={ready ? undefined : "Ticket estimate"} />}
        action={reviewFromSummary ? <Button className="h-touch shrink-0" onClick={openReview}>Review tickets</Button>
          : <><CalendarDays aria-hidden />Choose tickets</>} />
      <SelectionReview review={review} ready={ready} title="Review your example tickets" disclosure={bookingStatus}>
        <ReviewFields fields={[
          ["Admission", title], ["Package", ticket.title],
          [schedule?.label ?? "Preferred visit date", schedule ? ticket.scheduleDescription : date ? dateLabel.format(new Date(`${date}T00:00:00Z`)) : ""],
          [schedule ? "Tickets" : ticket.category, calculation],
        ]} />
        <ReviewTotal amount={amount} />
        <p className="text-label text-muted-foreground">{ticket.importantInformation}</p>
      </SelectionReview>
    </>
  );
}
