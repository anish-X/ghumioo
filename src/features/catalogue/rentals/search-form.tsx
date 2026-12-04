"use client";

import { useId, useRef, useState, useTransition } from "react";
import { format, parseISO } from "date-fns";
import { Clock, MapPin, Search } from "lucide-react";
import { Popover as PopoverPrimitive } from "radix-ui";
import { useRouter } from "next/navigation";
import { DateSelector } from "@/components/search/date-and-guest-selectors";
import { SearchInput, SearchPicker } from "@/components/search/search-fields";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Sheet, SheetContent, SheetDescription, SheetHeader, SheetTitle, SheetTrigger } from "@/components/ui/sheet";
import { cn } from "@/lib/utils";
import {
  alternateRentalReturns, emptyRentalCriteria, formatRentalDate, formatRentalDuration, isRentalDate, isRentalTime,
  rentalClock, rentalDuration, rentalHref, rentalLocations, rentalSearchError, type RentalCriteria, type RentalRoute,
} from "./search";
import type { RentalCategory, RentalInterval, RentalLocation, RentalPreference } from "./types";

function LocationOptions({ label, places, value, onChange }: {
  label: string; places: readonly RentalLocation[]; value: string; onChange: (value: string) => void;
}) {
  const [query, setQuery] = useState("");
  const words = query.trim().toLowerCase().split(/\s+/);
  const options = places.filter(({ label, region }) => words.every((word) => `${label} ${region}`.toLowerCase().includes(word)));
  return (
    <>
      <SearchInput label={`Find ${label.toLowerCase()}`} value={query} onChange={setQuery} placeholder="Search for a city…" />
      {options.length ? (
        <ul className="space-y-0.5">
          {options.map((place) => (
            <li key={place.id}>
              <PopoverPrimitive.Close asChild>
                <Button type="button" variant="ghost" aria-pressed={place.id === value}
                  onClick={() => onChange(place.id)}
                  className="h-auto min-h-touch w-full justify-start px-2 py-1.5 text-left whitespace-normal aria-pressed:bg-secondary">
                  <MapPin aria-hidden />
                  <span className="grid gap-0.5">{place.label}<span className="text-meta font-normal text-muted-foreground">{place.region}</span></span>
                </Button>
              </PopoverPrimitive.Close>
            </li>
          ))}
        </ul>
      ) : <p role="status" className="text-label text-muted-foreground">No locations match. Try a different city name.</p>}
      {value && <PopoverPrimitive.Close asChild>
        <Button type="button" size="sm" variant="outline" className="self-start" onClick={() => onChange("")}>Clear {label.toLowerCase()}</Button>
      </PopoverPrimitive.Close>}
    </>
  );
}

function LocationField({ label, places, value, onChange }: {
  label: string; places: readonly RentalLocation[]; value: string; onChange: (value: string) => void;
}) {
  return <SearchPicker transport label={label} value={places.find(({ id }) => id === value)?.label ?? "Choose location"}
    icon={<MapPin className="hidden text-muted-foreground sm:block" aria-hidden />}>
    <LocationOptions label={label} places={places} value={value} onChange={onChange} />
  </SearchPicker>;
}

const suggestedTimes = ["08:00", "10:00", "12:00", "14:00", "16:00", "18:00"];

function RentalTimeField({ label, value, onChange }: { label: string; value: string; onChange: (value: string) => void }) {
  const id = useId();
  return (
    <SearchPicker transport hideChevron label={label} value={isRentalTime(value) ? value : "Select time"} className="w-68"
      icon={<Clock className="hidden text-muted-foreground sm:block" aria-hidden />}>
      <label htmlFor={id} className="text-label font-semibold">{label}</label>
      <Input id={id} name={label === "Pickup time" ? "fromTime" : "toTime"} value={value} onChange={(event) => onChange(event.target.value)}
        autoComplete="off" spellCheck={false} maxLength={5} placeholder="10:00" aria-describedby={`${id}-hint`} />
      <p id={`${id}-hint`} className="text-meta text-muted-foreground">Nepal time, 24-hour clock (HH:MM)</p>
      <div className="grid grid-cols-3 gap-1">
        {suggestedTimes.map((time) => (
          <PopoverPrimitive.Close asChild key={time}>
            <Button type="button" size="sm" variant="outline" className="min-h-touch px-1 tabular-nums"
              aria-pressed={value === time} onClick={() => onChange(time)}>{time}</Button>
          </PopoverPrimitive.Close>
        ))}
      </div>
      <PopoverPrimitive.Close asChild><Button type="button" size="sm" className="self-end">Done</Button></PopoverPrimitive.Close>
    </SearchPicker>
  );
}

export function RentalTimingFields({ value, onChange, className }: {
  value: RentalInterval; onChange: (value: RentalInterval) => void; className?: string;
}) {
  const today = rentalClock().date;
  const earliestReturn = isRentalDate(value.fromDate) && value.fromDate > today ? value.fromDate : today;
  return (
    <div className={cn("grid min-w-0 gap-2 md:grid-cols-2", className)}>
      {([
        { label: "Pickup", date: "fromDate", time: "fromTime", earliest: today },
        { label: "Return", date: "toDate", time: "toTime", earliest: earliestReturn },
      ] as const).map(({ label, date, time, earliest }) => (
        <div className="grid min-w-0 grid-cols-[minmax(0,1.15fr)_minmax(0,1fr)] gap-1.5" key={date}>
          <DateSelector transport hideChevron label={`${label} date`} earliest={parseISO(earliest)}
            value={isRentalDate(value[date]) ? parseISO(value[date]) : undefined}
            onChange={(day) => onChange({ ...value, [date]: day ? format(day, "yyyy-MM-dd") : "" })} />
          <RentalTimeField label={`${label} time`} value={value[time]} onChange={(next) => onChange({ ...value, [time]: next })} />
        </div>
      ))}
    </div>
  );
}

export function RentalEligibilityFields({ preference, onChange, rider }: {
  preference: RentalPreference; onChange: (value: RentalPreference) => void; rider: boolean;
}) {
  const id = useId();
  return (
    <details open={preference.age || preference.licence ? true : undefined} className="text-label">
      <summary className="focus-ring w-fit cursor-pointer rounded-md py-2 font-medium text-link">
        {rider ? "Rider" : "Driver"} preferences <span className="font-normal text-muted-foreground">(optional)</span>
      </summary>
      <div className="grid gap-2 pt-1 sm:grid-cols-2">
        <div className="grid gap-1">
          <label htmlFor={`${id}-age`} className="text-meta text-muted-foreground">{rider ? "Rider age" : "Driver age"}</label>
          <Input id={`${id}-age`} name="age" type="number" inputMode="numeric" min={1} max={120}
            value={preference.age || ""} onChange={(event) => onChange({ ...preference, age: event.target.valueAsNumber || 0 })} />
        </div>
        <div className="grid gap-1">
          <label htmlFor={`${id}-licence`} className="text-meta text-muted-foreground">Licence country</label>
          <select id={`${id}-licence`} name="licence" className="form-control h-control w-full" value={preference.licence}
            onChange={(event) => {
              const value = event.target.value;
              onChange({ ...preference, licence: value === "nepal" || value === "other" ? value : "" });
            }}>
            <option value="">Choose country</option><option value="nepal">Nepal</option><option value="other">Other country</option>
          </select>
        </div>
      </div>
      <p className="mt-2 text-meta text-muted-foreground">Example age limits apply. Ask the operator which licence documents they accept.</p>
    </details>
  );
}

interface SearchProps {
  category: RentalCategory;
  routes: readonly RentalRoute[];
  initial?: RentalCriteria;
}

function RentalSearchForm({ category, routes, initial = emptyRentalCriteria, landing, onSubmitted }: SearchProps & {
  landing?: boolean; onSubmitted?: () => void;
}) {
  const router = useRouter();
  const [criteria, setCriteria] = useState(initial);
  const [different, setDifferent] = useState(Boolean(initial.destination && initial.destination !== initial.origin));
  const [error, setError] = useState("");
  const errorRef = useRef<HTMLParagraphElement>(null);
  const [pending, startTransition] = useTransition();
  const locations = rentalLocations(routes);
  const returns = alternateRentalReturns(routes, criteria.origin);
  const rider = category.id === "bike-scooter-rentals";
  const duration = rentalDuration(criteria);
  function change(next: RentalPreference) {
    setCriteria({ ...criteria, ...next });
    setError("");
  }

  return (
    <form role="search" aria-label={`Search ${category.name}`} data-slot="rental-search"
      className={cn("grid gap-2.5", landing && "rounded-xl border bg-card p-3 shadow-sticky sm:p-4")}
      noValidate onSubmit={(event) => {
        event.preventDefault();
        const rangeError = criteria.age && (!Number.isInteger(criteria.age) || criteria.age < 1 || criteria.age > 120) ? "Enter an age between 1 and 120." : "";
        const issue = rangeError || (different && !criteria.destination ? "Choose a return location." : rentalSearchError(routes, criteria, landing));
        if (issue) {
          setError(issue);
          requestAnimationFrame(() => errorRef.current?.focus());
          return;
        }
        startTransition(() => router.push(rentalHref(category.searchRoute, criteria)));
        onSubmitted?.();
      }}>
      <label className="flex min-h-touch w-fit items-center gap-2 text-label">
        <input type="checkbox" className="size-4 shrink-0 accent-primary" checked={different}
          disabled={!different && !returns.length} onChange={(event) => {
            setDifferent(event.target.checked);
            change({ ...criteria, destination: "" });
          }} />
        Return to a different location
      </label>
      {criteria.origin && !returns.length && !different && <p className="text-meta text-muted-foreground">Return to your pickup city for these examples.</p>}
      <div className="grid min-w-0 items-start gap-2 xl:grid-cols-[minmax(13rem,1fr)_minmax(31rem,1.55fr)_auto]">
        <div className={cn("grid min-w-0 gap-1.5", different && "sm:grid-cols-2")}>
          <LocationField label="Pickup location" value={criteria.origin} places={locations} onChange={(origin) => {
            const allowed = alternateRentalReturns(routes, origin);
            const destination = allowed.some(({ id }) => id === criteria.destination) ? criteria.destination : "";
            setDifferent(different && allowed.length > 0);
            change({ ...criteria, origin, destination });
          }} />
          {different && <LocationField label="Return location" value={criteria.destination} places={returns}
            onChange={(destination) => change({ ...criteria, destination })} />}
        </div>
        <RentalTimingFields value={criteria} onChange={(interval) => change({ ...criteria, ...interval })} />
        <Button type="submit" disabled={pending} className="h-14 w-full xl:w-auto"><Search aria-hidden />{pending ? "Searching…" : "Search rentals"}</Button>
      </div>
      <div className="flex flex-wrap items-start justify-between gap-x-5 gap-y-1">
        <RentalEligibilityFields preference={criteria} rider={rider} onChange={change} />
        <p className="py-2 text-meta text-muted-foreground" aria-live="polite">
          {duration.minutes ? `${formatRentalDuration(duration.minutes)} · ` : ""}Nepal local time
        </p>
      </div>
      {error && <p ref={errorRef} role="alert" tabIndex={-1} className="field-error">{error}</p>}
    </form>
  );
}

export function RentalLandingSearch(props: SearchProps) {
  return <RentalSearchForm {...props} landing />;
}

export function RentalSearchEditor({ category, routes, initial = emptyRentalCriteria }: SearchProps) {
  const [open, setOpen] = useState(false);
  const locations = rentalLocations(routes);
  const from = locations.find(({ id }) => id === initial.origin)?.label;
  const to = locations.find(({ id }) => id === initial.destination)?.label;
  const duration = rentalDuration(initial);
  return (
    <Sheet open={open} onOpenChange={setOpen}>
      <div className="grid min-w-0 grid-cols-[minmax(0,1fr)_auto] items-center gap-x-2 gap-y-1 rounded-xl border bg-card p-3 sm:px-4">
        <p className="text-label font-semibold">{from ? `${from} pickup · ${to ?? from} return` : "All pickup locations"}</p>
        <p className="col-span-2 text-meta text-muted-foreground">
          {duration.minutes ? `${formatRentalDate(initial.fromDate)} ${initial.fromTime} to ${formatRentalDate(initial.toDate)} ${initial.toTime} · ${formatRentalDuration(duration.minutes)}` : "Add dates and times for a rental total"}
        </p>
        <SheetTrigger asChild><Button type="button" size="sm" variant="outline" className="col-start-2 row-start-1">Edit search</Button></SheetTrigger>
      </div>
      <SheetContent side="bottom" className="max-h-[90dvh] overscroll-contain">
        <SheetHeader className="mx-auto w-full max-w-6xl pb-0">
          <SheetTitle>Edit rental search</SheetTitle>
          <SheetDescription>Choose your pickup, return and preferred rental period.</SheetDescription>
        </SheetHeader>
        <div className="mx-auto w-full max-w-6xl px-4 pb-[max(1rem,env(safe-area-inset-bottom))] sm:px-6">
          <RentalSearchForm category={category} routes={routes} initial={initial} onSubmitted={() => setOpen(false)} />
        </div>
      </SheetContent>
    </Sheet>
  );
}
