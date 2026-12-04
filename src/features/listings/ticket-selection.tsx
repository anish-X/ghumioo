"use client";

import { useState, type ReactNode } from "react";
import { CalendarDays, Minus, Plus, Ticket } from "lucide-react";
import { format, parseISO } from "date-fns";
import { DateSelector } from "@/components/search/date-and-guest-selectors";
import { Button } from "@/components/ui/button";
import { Dialog, DialogClose, DialogContent, DialogDescription, DialogHeader, DialogTitle, DialogTrigger } from "@/components/ui/dialog";
import { validPackageQuantity, type TicketPackage, type TicketPreference, type TicketSchedule } from "@/features/catalogue/tickets/packages";
import { ticketToday, validTicketDate } from "@/features/catalogue/tickets/search";
import { formatNpr } from "@/lib/money";

const dateLabel = new Intl.DateTimeFormat("en-GB", { dateStyle: "medium", timeZone: "Asia/Kathmandu" });
const bookingStatus = "Live availability and booking are unavailable for this example.";
const sectionClass = "scroll-mt-16 space-y-4 rounded-sm border-t py-5 sm:py-6";

function TicketTotals({ ticket, date, quantity, schedule, showTotal = true }: {
  ticket: TicketPackage;
  date: string;
  quantity: number;
  schedule?: TicketSchedule;
  showTotal?: boolean;
}) {
  const unitPrice = formatNpr(ticket.price.amountMinor);
  const total = formatNpr(ticket.price.amountMinor * quantity);

  return (
    <dl className="space-y-3 text-label" aria-live="polite">
      <div className="space-y-0.5">
        <dt className="text-muted-foreground">Package</dt>
        <dd className="font-semibold">{ticket.title}</dd>
      </div>
      <div className="flex flex-wrap justify-between gap-x-3">
        <dt className="text-muted-foreground">{schedule?.label ?? "Preferred visit date"}</dt>
        <dd>{schedule ? ticket.scheduleDescription : date ? dateLabel.format(new Date(`${date}T00:00:00Z`)) : "No date selected"}</dd>
      </div>
      <div className="flex flex-wrap justify-between gap-x-3">
        <dt className="text-muted-foreground">{schedule ? "Tickets" : ticket.category}</dt>
        <dd>{quantity} × {unitPrice}</dd>
      </div>
      {showTotal && (
        <div className="flex flex-wrap items-baseline justify-between gap-x-3 border-t pt-3">
          <dt className="font-semibold">Example total</dt>
          <dd className="text-card-title font-bold tabular-nums">{total}</dd>
        </div>
      )}
    </dl>
  );
}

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

export function TicketSelection({ packages, schedule, initial, adjusted, intro, children }: {
  packages: readonly [TicketPackage, ...TicketPackage[]];
  schedule?: TicketSchedule;
  initial: TicketPreference;
  adjusted: boolean;
  intro: ReactNode;
  children: ReactNode;
}) {
  const [selection, setSelection] = useState(initial);
  const [showDateError, setShowDateError] = useState(false);
  const [showAdjustment, setShowAdjustment] = useState(adjusted);
  const selectedPackage = packages.find(({ id }) => id === selection.packageId);
  const ticket = selectedPackage ?? packages[0];
  const { date, quantity } = selection;
  const today = ticketToday();
  const validDate = schedule ? date === "" : Boolean(date) && validTicketDate(date);
  const validSelection = Boolean(selectedPackage) && validPackageQuantity(ticket.quantity, quantity);
  const total = formatNpr(ticket.price.amountMinor * quantity);

  function updatePackage(packageId: string) {
    const next = packages.find(({ id }) => id === packageId);
    if (!next) return;
    setSelection((current) => ({
      ...current, packageId, quantity: validPackageQuantity(next.quantity, current.quantity) ? current.quantity : next.quantity.min,
    }));
  }

  function updateQuantity(delta: number) {
    setSelection((current) => {
      const next = current.quantity + delta;
      return validPackageQuantity(ticket.quantity, next) ? { ...current, quantity: next } : current;
    });
  }

  function resetSelection() {
    setSelection({ packageId: packages[0].id, date: "", quantity: packages[0].quantity.min });
    setShowDateError(false);
    setShowAdjustment(false);
  }

  return (
    <>
      <div className="grid items-start gap-x-8 lg:grid-cols-[minmax(0,1fr)_var(--container-booking-rail)]">
        <div className="min-w-0">
          {intro}
          <section id="packages" tabIndex={-1} aria-labelledby="packages-title" className={sectionClass}>
            <h2 id="packages-title" className="text-section font-title">Package options</h2>
            {showAdjustment && <p role="status" className="rounded-lg bg-warning-surface p-3 text-label text-warning">
              {schedule ? "This link included an unsupported date, package or quantity. Review the ticket example below."
                : "Some preferences in this link were invalid. Review the date, package and quantity below."}
            </p>}
            <div className="space-y-5 rounded-xl border bg-muted/60 p-3 sm:p-5">
              <fieldset className="grid gap-2">
                <legend className="field-label mb-2">Package</legend>
                {packages.map((option) => (
                  <label key={option.id} className="grid min-h-touch cursor-pointer grid-cols-[auto_minmax(0,1fr)] items-start gap-x-3 gap-y-1 rounded-lg border bg-background p-3 hover:border-input has-checked:border-primary has-checked:bg-secondary sm:grid-cols-[auto_minmax(0,1fr)_auto] sm:items-center">
                    <input type="radio" name="ticket-package" value={option.id} checked={selection.packageId === option.id}
                      onChange={(event) => updatePackage(event.currentTarget.value)} className="mt-1 size-4 accent-primary sm:mt-0" />
                    <span>
                      <span className="block text-label font-semibold">{option.title}</span>
                      <span className="block text-meta text-muted-foreground">{schedule ? option.validity : `${option.category} · ${option.validity}`}</span>
                    </span>
                    <span className="col-start-2 text-meta text-muted-foreground sm:col-start-auto">
                      <strong className="text-label font-bold text-foreground tabular-nums">{formatNpr(option.price.amountMinor)}</strong>
                      {" "}per {option.price.basis}
                    </span>
                  </label>
                ))}
              </fieldset>
              {schedule ? (
                <div className="space-y-1 rounded-lg border bg-background p-3">
                  <p className="field-label">{schedule.label}</p>
                  <p className="text-label">{ticket.scheduleDescription}</p>
                  <p className="text-meta text-muted-foreground">{schedule.unavailable}</p>
                </div>
              ) : <div className="space-y-2">
                <DateSelector label="Preferred visit date" value={date ? parseISO(date) : undefined} earliest={parseISO(today)}
                  onChange={(next) => {
                    setSelection((current) => ({ ...current, date: next ? format(next, "yyyy-MM-dd") : "" }));
                    setShowDateError(false);
                  }} />
                {showDateError && <p role="alert" className="field-error">Choose today or a future date in Nepal to review your tickets.</p>}
                <p className="text-meta text-muted-foreground">Your date is a planning preference. Availability and entry times require venue confirmation.</p>
              </div>}
              <div className="flex flex-wrap items-center justify-between gap-2 border-t pt-4" role="group" aria-label="Ticket quantity">
                <div>
                  <p className="text-label font-semibold">{ticket.category}</p>
                  <p className="text-meta text-muted-foreground">{formatNpr(ticket.price.amountMinor)} per ticket</p>
                </div>
                <div className="flex items-center gap-2">
                  <Button type="button" size="icon-sm" variant="outline" aria-label="Remove one ticket" disabled={quantity <= ticket.quantity.min}
                    onClick={() => updateQuantity(-1)}><Minus aria-hidden /></Button>
                  <output className="min-w-6 text-center tabular-nums" aria-label="Selected ticket quantity">{quantity}</output>
                  <Button type="button" size="icon-sm" variant="outline" aria-label="Add one ticket" disabled={quantity >= ticket.quantity.max}
                    onClick={() => updateQuantity(1)}><Plus aria-hidden /></Button>
                </div>
              </div>
              <div className="flex flex-wrap items-center justify-between gap-x-3 gap-y-2 border-t pt-4">
                <Button type="button" variant="link" className="h-touch px-0 text-label" onClick={resetSelection}>Reset selection</Button>
                <Dialog>
                  <DialogTrigger asChild>
                    <Button type="button" className="h-touch" disabled={!validSelection} onClick={(event) => {
                      if (!validDate) {
                        event.preventDefault();
                        setShowDateError(true);
                      }
                    }}>Review selection</Button>
                  </DialogTrigger>
                  <DialogContent>
                    <DialogHeader>
                      <DialogTitle>Review your example tickets</DialogTitle>
                      <DialogDescription>{bookingStatus}</DialogDescription>
                    </DialogHeader>
                    <TicketTotals ticket={ticket} date={date} quantity={quantity} schedule={schedule} />
                    <DialogClose asChild><Button type="button" variant="outline" className="justify-self-start">Back to selection</Button></DialogClose>
                  </DialogContent>
                </Dialog>
              </div>
            </div>
          </section>
          <TicketTerms ticket={ticket} />
          {children}
        </div>
        <aside aria-labelledby="ticket-summary-title" className="sticky top-4 hidden space-y-3 rounded-xl border bg-card p-5 lg:block">
          <h2 id="ticket-summary-title" className="text-label font-semibold">Ticket summary</h2>
          <p className="flex flex-wrap items-baseline justify-between gap-x-3 text-label text-muted-foreground" aria-live="polite">
            Example total <strong className="text-section font-title text-foreground tabular-nums">{total}</strong>
          </p>
          <Button asChild className="h-touch w-full"><a href="#packages"><Ticket aria-hidden />Choose tickets</a></Button>
          <div className="border-t pt-3"><TicketTotals ticket={ticket} date={date} quantity={quantity} schedule={schedule} showTotal={false} /></div>
          <p className="text-meta text-muted-foreground">{bookingStatus}</p>
        </aside>
      </div>
      <div role="group" aria-label="Mobile ticket summary"
        className="sticky bottom-0 z-(--layer-sticky) -mx-(--page-gutter) flex items-center justify-between gap-3 border-t bg-background px-(--page-gutter) pt-2 pb-[max(0.5rem,env(safe-area-inset-bottom))] shadow-sticky lg:hidden">
        <div>
          <p className="text-meta text-muted-foreground">Example total</p>
          <strong className="text-card-title tabular-nums" aria-live="polite">{total}</strong>
        </div>
        <Button asChild className="h-touch"><a href="#packages"><CalendarDays aria-hidden />Choose tickets</a></Button>
      </div>
    </>
  );
}
