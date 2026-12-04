"use client";

import { useId, useState, useTransition, type ReactNode } from "react";
import { format, parseISO } from "date-fns";
import { useRouter } from "next/navigation";
import { DateSelector } from "@/components/search/date-and-guest-selectors";
import { DestinationSelector, type DestinationOption } from "@/components/search/destination-selector";
import { SearchInput } from "@/components/search/search-fields";
import { Button } from "@/components/ui/button";
import { normalizeMarketplaceQuery } from "@/config/marketplace-navigation";
import { cn } from "@/lib/utils";
import { defaultTicketCriteria, ticketQuantities, ticketSearchHref, ticketToday, validTicketDate, type TicketCriteria } from "./search";

interface TicketSearchFormProps {
  path: string;
  label: string;
  keywordLabel: string;
  placeholder: string;
  dateLabel?: string;
  destinations: readonly DestinationOption[];
  initial?: TicketCriteria;
  className?: string;
  heroHeading?: ReactNode;
  onSearch?: (criteria: TicketCriteria) => void;
}

export function TicketSearchForm({
  path, label, keywordLabel, placeholder, dateLabel, destinations, initial, className, heroHeading, onSearch,
}: TicketSearchFormProps) {
  const router = useRouter();
  const [pending, startTransition] = useTransition();
  const criteria = initial ?? defaultTicketCriteria;
  const [q, setQuery] = useState(criteria.q);
  const [destination, setDestination] = useState(criteria.destination);
  const [date, setDate] = useState(criteria.date ? parseISO(criteria.date) : undefined);
  const [quantity, setQuantity] = useState(criteria.quantity);
  const [invalidDate, setInvalidDate] = useState(false);
  const quantityId = useId();
  const compact = Boolean(heroHeading);
  const attractionHero = compact && Boolean(dateLabel);
  const keyword = <SearchInput label={keywordLabel} value={q} onChange={setQuery} placeholder={placeholder} embedded={compact} />;
  const preferences = (
    <>
      <DestinationSelector options={destinations} value={destination} onChange={setDestination} placeholder="Anywhere" compact={compact} />
      {dateLabel && <DateSelector label={dateLabel} value={date} earliest={parseISO(ticketToday())}
        onChange={(next) => { setDate(next); setInvalidDate(false); }} compact={compact} />}
    </>
  );

  return (
    <form role="search" aria-label={label} aria-busy={pending}
      className={cn(
        compact ? cn("flex flex-col justify-between gap-3 pt-3 pb-4 sm:justify-center sm:gap-5 sm:py-6",
          attractionHero ? "min-h-(--attractions-hero-touch-height) sm:min-h-(--attractions-hero-height)" : "min-h-56 sm:min-h-80")
          : "grid max-w-(--container-search) grid-cols-[minmax(0,1fr)_auto] items-end gap-2 rounded-xl border bg-card p-3 text-foreground sm:gap-3 sm:px-4 sm:py-3",
        className,
      )}
      onSubmit={(event) => {
        event.preventDefault();
        const preferredDate = dateLabel && date ? format(date, "yyyy-MM-dd") : "";
        if (!validTicketDate(preferredDate)) {
          setInvalidDate(true);
          return;
        }
        const next = {
          ...criteria, q: normalizeMarketplaceQuery(q), destination, date: preferredDate, quantity,
        };
        if (onSearch) onSearch(next);
        else startTransition(() => router.push(ticketSearchHref(path, next)));
      }}>
      {compact ? (
        <>
          <div data-slot={attractionHero ? "attractions-search-group" : "ticket-search-group"}
            className={cn("flex h-12 items-center gap-1 rounded-lg border bg-card p-0.5 text-foreground sm:order-3 sm:h-search sm:p-1.5 [&>div]:min-w-0 [&>div]:flex-1",
              attractionHero ? "max-w-(--attractions-search-width)" : "max-w-3xl")}>
            {keyword}
            <Button type="submit" className={cn("h-touch px-3", attractionHero ? "sm:w-(--attractions-search-action-width)" : "sm:w-32")} disabled={pending}>
              {pending ? "Searching…" : "Search"}
            </Button>
          </div>
          <div className="sm:order-1">{heroHeading}</div>
          <div data-slot={attractionHero ? "attractions-search-preferences" : "ticket-search-preferences"}
            className={cn("grid gap-2 sm:order-2 sm:gap-3", attractionHero
              ? "grid-cols-2 sm:grid-cols-[13.3125rem_11rem]" : "max-w-64 sm:max-w-56")}>
            {preferences}
          </div>
        </>
      ) : (
        <>
          {keyword}
          <Button size="lg" type="submit" className="px-4 sm:min-w-35" disabled={pending}>
            {pending ? "Searching…" : "Search"}
          </Button>
          <div data-slot="ticket-search-criteria" className={cn("col-span-full grid min-w-0 grid-cols-2 items-end gap-2 sm:gap-3", initial && dateLabel && "sm:grid-cols-3")}>
            {preferences}
            {initial && (
              <div className="grid min-w-0 gap-2">
                <label htmlFor={quantityId} className="field-label">Ticket quantity</label>
                <select id={quantityId} name="quantity" className="form-control h-search w-full" value={quantity}
                  onChange={(event) => setQuantity(Number(event.target.value))}>
                  {ticketQuantities.map((count) => <option key={count} value={count}>{count}</option>)}
                </select>
              </div>
            )}
          </div>
        </>
      )}
      {invalidDate && <p role="alert" className={cn("field-error", compact ? "order-last w-fit rounded-md bg-destructive-surface px-3 py-2" : "col-span-full")}>Choose today or a future date.</p>}
    </form>
  );
}
