"use client";

import { useId, useState, useTransition, type ReactNode } from "react";
import { format, parseISO } from "date-fns";
import { CalendarDays, ChevronDown } from "lucide-react";
import { useRouter } from "next/navigation";
import { DateSelector, GuestSelector } from "@/components/search/date-and-guest-selectors";
import { DestinationSelector, type DestinationOption } from "@/components/search/destination-selector";
import { SearchInput } from "@/components/search/search-fields";
import { Sheet, SheetContent, SheetDescription, SheetHeader, SheetTitle, SheetTrigger } from "@/components/ui/sheet";
import { Button } from "@/components/ui/button";
import { normalizeMarketplaceQuery } from "@/config/marketplace-navigation";
import { cn } from "@/lib/utils";
import { dayPeriods, defaultLeisureCriteria, leisureHref, leisureToday, maxLeisureGuests, validLeisureDate, type LeisureCriteria } from "./search";

export function LeisureSelectField({ label, value, onChange, children }: {
  label: string; value: string; onChange: (value: string) => void; children: ReactNode;
}) {
  const id = useId();
  return (
    <div className="grid min-w-0 content-start gap-2">
      <label className="field-label" htmlFor={id}>{label}</label>
      <select id={id} className="form-control h-search w-full" value={value} onChange={(event) => onChange(event.target.value)}>
        {children}
      </select>
    </div>
  );
}

interface LeisureSearchFormProps {
  path: string;
  label: string;
  keywordLabel: string;
  placeholder: string;
  destinations: readonly DestinationOption[];
  pool: boolean;
  initial?: LeisureCriteria;
  className?: string;
  onSubmitted?: () => void;
}

export function LeisureSearchForm({
  path, label, keywordLabel, placeholder, destinations, pool, initial = defaultLeisureCriteria, className, onSubmitted,
}: LeisureSearchFormProps) {
  const router = useRouter();
  const [pending, startTransition] = useTransition();
  const [query, setQuery] = useState(initial.q);
  const [destination, setDestination] = useState(initial.destination);
  const [date, setDate] = useState(initial.date ? parseISO(initial.date) : undefined);
  const [period, setPeriod] = useState(initial.period);
  const [guests, setGuests] = useState({ adults: initial.adults, children: initial.children });
  const [open, setOpen] = useState(false);
  const [invalidDate, setInvalidDate] = useState(false);
  const preferencesId = useId();
  const preferencesLabel = pool ? "Visit details" : "Session details";

  return (
    <form role="search" aria-label={label} aria-busy={pending}
      className={cn("grid w-full max-w-(--container-search) grid-cols-[minmax(0,1fr)_auto] items-end gap-2 rounded-xl border bg-card p-3 text-foreground sm:gap-3 sm:px-4", className)}
      onSubmit={(event) => {
        event.preventDefault();
        const preferredDate = date ? format(date, "yyyy-MM-dd") : "";
        if (!validLeisureDate(preferredDate)) {
          setOpen(true);
          setInvalidDate(true);
          return;
        }
        startTransition(() => router.push(leisureHref(path, {
          ...initial, q: normalizeMarketplaceQuery(query), destination, date: preferredDate, period, ...guests,
        })));
        onSubmitted?.();
      }}>
      <SearchInput label={keywordLabel} value={query} onChange={setQuery} placeholder={placeholder} />
      <Button size="lg" type="submit" className="px-4 sm:min-w-35" disabled={pending}>{pending ? "Searching…" : "Search"}</Button>
      <div className="col-span-full grid min-w-0 grid-cols-[minmax(0,1fr)_auto] items-end gap-2 sm:gap-3">
        <DestinationSelector options={destinations} value={destination} onChange={setDestination} placeholder="Anywhere" />
        <Button type="button" variant="outline" size="lg" aria-expanded={open} aria-controls={preferencesId}
          aria-label={`${preferencesLabel}: date, time and guests`}
          className="gap-1 px-2 text-label sm:gap-2 sm:px-4" onClick={() => setOpen(!open)}>
          <CalendarDays className="hidden sm:block" aria-hidden />
          {preferencesLabel} <ChevronDown className={cn("max-sm:size-3", open && "rotate-180")} aria-hidden />
        </Button>
      </div>

      <div id={preferencesId} hidden={!open} className="col-span-full border-t pt-3">
        <div className="grid gap-3 sm:grid-cols-3">
          <DateSelector compact label={pool ? "Visit date" : "Preferred date"} value={date} earliest={parseISO(leisureToday())}
            onChange={(next) => { setDate(next); setInvalidDate(false); }} />
          <LeisureSelectField label="Preferred time (Nepal time)" value={period}
            onChange={(value) => setPeriod(dayPeriods.find(({ id }) => id === value)?.id ?? "")}>
            <option value="">Any time</option>
            {dayPeriods.map(({ id, label }) => <option value={id} key={id}>{label}</option>)}
          </LeisureSelectField>
          {pool ? (
            <GuestSelector value={guests} maxGuests={maxLeisureGuests}
              onChange={({ adults, children }) => setGuests({ adults, children })} />
          ) : (
            <LeisureSelectField label="Guests" value={String(guests.adults)}
              onChange={(value) => setGuests({ adults: Number(value), children: 0 })}>
              {Array.from({ length: maxLeisureGuests }, (_, i) => (
                <option key={i + 1} value={i + 1}>{i + 1} {i === 0 ? "guest" : "guests"}</option>
              ))}
            </LeisureSelectField>
          )}
        </div>
        <p className="mt-2 text-meta text-muted-foreground">Dates are planning preferences. Times filter the example windows.</p>
        {invalidDate && <p role="alert" className="mt-2 field-error">Choose today or a future date.</p>}
      </div>
    </form>
  );
}

export function LeisureSearchEditor({ summary, ...props }: LeisureSearchFormProps & { summary: string }) {
  const [open, setOpen] = useState(false);
  return (
    <Sheet open={open} onOpenChange={setOpen}>
      <div className="flex items-center justify-between gap-3 rounded-xl border bg-card p-3 sm:px-4">
        <div className="min-w-0">
          <p className="break-words text-label font-semibold">{props.initial?.q || "All " + (props.pool ? "pool experiences" : "wellness experiences")}</p>
          <p className="text-meta text-muted-foreground">{summary}</p>
        </div>
        <SheetTrigger asChild>
          <Button type="button" variant="outline" className="min-h-touch shrink-0">Edit search</Button>
        </SheetTrigger>
      </div>
      <SheetContent side="bottom" className="max-h-[90dvh] overflow-y-auto overscroll-contain">
        <SheetHeader className="mx-auto w-full max-w-4xl">
          <SheetTitle>{props.label}</SheetTitle>
          <SheetDescription>Choose a destination and update your search preferences.</SheetDescription>
        </SheetHeader>
        <div className="mx-auto w-full max-w-4xl px-4 pb-[max(1rem,env(safe-area-inset-bottom))]">
          <LeisureSearchForm key={JSON.stringify(props.initial)} {...props} className="max-w-none" onSubmitted={() => setOpen(false)} />
        </div>
      </SheetContent>
    </Sheet>
  );
}
