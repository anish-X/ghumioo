"use client";

import { useId, useRef, useState, useTransition } from "react";
import { format, parseISO } from "date-fns";
import { ArrowLeftRight, ArrowRight, MapPin, Minus, Plane, Plus, Search, Users } from "lucide-react";
import { Popover as PopoverPrimitive } from "radix-ui";
import { useRouter } from "next/navigation";
import { DateSelector } from "@/components/search/date-and-guest-selectors";
import { SearchInput, SearchPicker } from "@/components/search/search-fields";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Sheet, SheetContent, SheetDescription, SheetHeader, SheetTitle, SheetTrigger } from "@/components/ui/sheet";
import {
  defaultTransportCriteria, formatTransportDate, matchesTransportRoute, transportClock, transportDateError,
  transportHref, transportLimits, transportRouteError, transportSearchPath, type TransportCriteria,
} from "./search";
import type { TransportPlace, TransportPreference, TransportRoute } from "./types";

function LocationOptions({ places, value, onChange, label, charter }: {
  places: readonly TransportPlace[]; value: string; onChange: (id: string) => void; label: string; charter?: boolean;
}) {
  const [query, setQuery] = useState("");
  const terms = query.trim().toLowerCase().split(/\s+/);
  const options = places.filter(({ label, region, kind }) =>
    terms.every((term) => `${label} ${region} ${kind}`.toLowerCase().includes(term)));
  return (
    <>
      <SearchInput label={`Find ${label.toLowerCase()}`} value={query} onChange={setQuery} placeholder={charter ? "Search city…" : "Search city or airport…"} />
      {options.length ? (
        <ul className="grid gap-0.5">
          {options.map((place) => (
            <li key={place.id}>
              <PopoverPrimitive.Close asChild>
                <Button type="button" variant="ghost" aria-pressed={place.id === value} onClick={() => onChange(place.id)}
                  className="h-auto min-h-touch w-full justify-start gap-2 px-2 py-1.5 text-left whitespace-normal aria-pressed:bg-secondary">
                  {place.kind === "airport" ? <Plane aria-hidden /> : <MapPin aria-hidden />}
                  <span className="grid gap-0.5">
                    <span>{place.label}</span>
                    <span className="text-meta font-normal text-muted-foreground">{place.kind === "airport" ? "Airport" : "City"} · {place.region}</span>
                  </span>
                </Button>
              </PopoverPrimitive.Close>
            </li>
          ))}
        </ul>
      ) : (
        <p role="status" className="text-label text-muted-foreground">No matching locations for this direction. Try another name or change the other stop.</p>
      )}
      {value && (
        <PopoverPrimitive.Close asChild>
          <Button type="button" size="sm" variant="outline" className="self-start" onClick={() => onChange("")}>Clear {label.toLowerCase()}</Button>
        </PopoverPrimitive.Close>
      )}
    </>
  );
}

function LocationField({ label, value, places, current, onChange, charter }: {
  label: string; value: string; places: readonly TransportPlace[]; current?: TransportPlace; onChange: (id: string) => void; charter?: boolean;
}) {
  return (
    <SearchPicker transport label={label} value={current?.label ?? "Choose location"}
      icon={<MapPin className="text-muted-foreground" aria-hidden />}>
      <LocationOptions charter={charter} label={label} value={value} places={places} onChange={onChange} />
    </SearchPicker>
  );
}

export function TransportDateField({ date, onChange }: { date: string; onChange: (value: string) => void }) {
  return <DateSelector transport label="Departure date" value={date ? parseISO(date) : undefined}
    earliest={parseISO(transportClock().date)} onChange={(value) => onChange(value ? format(value, "yyyy-MM-dd") : "")} />;
}

export function TransportTimeField({ time, onChange }: { time: string; onChange: (value: string) => void }) {
  const id = useId();
  return (
    <div className="grid min-w-0 gap-1">
      <label htmlFor={id} className="text-meta font-medium text-muted-foreground">Preferred pickup time <span className="font-normal">(optional)</span></label>
      <Input id={id} name="fromTime" type="time" value={time} onChange={(event) => onChange(event.target.value)} />
      <p className="text-meta text-muted-foreground">Nepal time</p>
    </div>
  );
}

function Counter({ label, count, minimum, maximum, onChange, quickSelect }: {
  label: string; count: number; minimum: number; maximum: number; onChange: (value: number) => void; quickSelect?: boolean;
}) {
  return (
    <div className="flex flex-wrap items-center justify-between gap-2">
      <span className="font-medium">{label}</span>
      <div className="flex items-center gap-2">
        <Button type="button" variant="outline" size="icon-sm" className="size-touch" disabled={count <= minimum}
          aria-label={`Remove one ${label === "Passengers" ? "passenger" : "luggage item"}`} onClick={() => onChange(count - 1)}>
          <Minus aria-hidden />
        </Button>
        {quickSelect ? (
          <select aria-label={label} value={count} className="form-control min-h-touch tabular-nums"
            onChange={(event) => onChange(Number(event.target.value))}>
            {Array.from({ length: maximum - minimum + 1 }, (_, i) => i + minimum).map((value) => (
              <option key={value} value={value}>{value}</option>
            ))}
          </select>
        ) : <output aria-label={label} className="w-5 text-center tabular-nums">{count}</output>}
        <Button type="button" variant="outline" size="icon-sm" className="size-touch" disabled={count >= maximum}
          aria-label={`Add one ${label === "Passengers" ? "passenger" : "luggage item"}`} onClick={() => onChange(count + 1)}>
          <Plus aria-hidden />
        </Button>
      </div>
    </div>
  );
}

export function TransportPartyField({ party, onChange, limits = transportLimits, charter = false }: {
  party: TransportPreference; onChange: (next: TransportPreference) => void;
  limits?: typeof transportLimits; charter?: boolean;
}) {
  const { passengers, bags } = party;
  return (
    <SearchPicker transport wrapValue={charter} hideChevron={charter} label={charter ? "Group & luggage" : "Passengers"}
      value={charter ? `${passengers} ${passengers === 1 ? "guest" : "guests"}, ${bags} ${bags === 1 ? "bag" : "bags"}`
        : `${passengers} ${passengers === 1 ? "passenger" : "passengers"}`}
      icon={<Users className="text-muted-foreground" aria-hidden />}>
      <Counter label="Passengers" count={passengers} minimum={1} maximum={limits.passengers} quickSelect={charter}
        onChange={(next) => onChange({ ...party, passengers: next })} />
      <Counter label="Luggage items" count={bags} minimum={0} maximum={limits.bags} quickSelect={charter}
        onChange={(next) => onChange({ ...party, bags: next })} />
      <PopoverPrimitive.Close asChild><Button type="button" size="sm" className="self-end">Done</Button></PopoverPrimitive.Close>
    </SearchPicker>
  );
}

interface TransportSearchFormProps {
  places: readonly TransportPlace[];
  routes: readonly TransportRoute[];
  initial?: TransportCriteria;
  requireRoute?: boolean;
  onSubmitted?: () => void;
  charter?: { path: string; limits: typeof transportLimits };
}

export function TransportSearchForm({ places, routes, initial = defaultTransportCriteria, requireRoute = true, onSubmitted, charter }: TransportSearchFormProps) {
  const router = useRouter();
  const [preference, setPreference] = useState<TransportPreference>(initial);
  const [error, setError] = useState("");
  const [pending, startTransition] = useTransition();
  const errorRef = useRef<HTMLParagraphElement>(null);
  const { origin, destination, fromDate, fromTime } = preference;
  const canReverse = Boolean(origin && destination && routes.some((route) => matchesTransportRoute(route, { origin: destination, destination: origin })));

  function change(next: TransportPreference) {
    setPreference(next);
    setError("");
  }

  return (
    <form role="search" aria-label={charter ? "Search Bus Rentals" : "Search Transport"} aria-busy={pending} data-slot="transport-search"
      className="grid gap-3 rounded-xl border bg-card p-3 text-foreground sm:p-4"
      onSubmit={(event) => {
        event.preventDefault();
        const issue = transportRouteError(routes, preference, requireRoute) || transportDateError(preference);
        if (issue) {
          setError(issue);
          requestAnimationFrame(() => errorRef.current?.focus());
          return;
        }
        const href = transportHref(charter?.path ?? transportSearchPath, { ...preference, filters: initial.filters, sort: initial.sort });
        startTransition(() => router.push(href));
        onSubmitted?.();
      }}>
      <div className="grid min-w-0 gap-2 lg:grid-cols-[minmax(0,2.8fr)_minmax(0,1fr)_minmax(0,1fr)_auto] lg:items-start">
        <div className="grid min-w-0 grid-cols-[minmax(0,1fr)_auto] items-center gap-1.5 sm:grid-cols-[minmax(0,1fr)_auto_minmax(0,1fr)] sm:gap-2">
          <LocationField charter={Boolean(charter)} label="Pickup location" value={origin} current={places.find(({ id }) => id === origin)}
            places={places.filter(({ id }) => id === origin || routes.some((route) => matchesTransportRoute(route, { origin: id, destination })))}
            onChange={(id) => change({ ...preference, origin: id })} />
          <Button type="button" variant="outline" size="icon-sm" className="size-touch rounded-full max-sm:col-start-2 max-sm:row-span-2 max-sm:row-start-1 max-sm:size-11"
            disabled={!canReverse} aria-label="Reverse route"
            onClick={() => change({ ...preference, origin: destination, destination: origin })}>
            <ArrowLeftRight className="max-sm:rotate-90" aria-hidden />
          </Button>
          <LocationField charter={Boolean(charter)} label="Drop-off location" value={destination} current={places.find(({ id }) => id === destination)}
            places={places.filter(({ id }) => id === destination || routes.some((route) => matchesTransportRoute(route, { origin, destination: id })))}
            onChange={(id) => change({ ...preference, destination: id })} />
        </div>
        <div className="grid grid-cols-2 gap-2 lg:contents">
          <TransportDateField date={fromDate} onChange={(value) => change({ ...preference, fromDate: value, fromTime: value ? fromTime : "" })} />
          <TransportPartyField party={preference} onChange={change} charter={Boolean(charter)} limits={charter?.limits} />
        </div>
        <Button type="submit" disabled={pending} className="h-14 lg:px-5">
          <Search aria-hidden /> {pending ? "Searching…" : charter ? "Search charters" : "Search rides"}
        </Button>
      </div>
      <details className="group" open={initial.fromTime ? true : undefined}>
        <summary className="focus-ring flex min-h-touch w-fit cursor-pointer list-none items-center gap-2 rounded-sm px-1 text-label font-medium text-link [&::-webkit-details-marker]:hidden">
          <Plus className="size-4 group-open:hidden" aria-hidden /><Minus className="hidden size-4 group-open:block" aria-hidden />
          {fromTime ? `Preferred pickup at ${fromTime}` : "Add a preferred pickup time"}
        </summary>
        <div className="max-w-56 px-1 pb-1"><TransportTimeField time={fromTime} onChange={(value) => change({ ...preference, fromTime: value })} /></div>
      </details>
      {error && <p ref={errorRef} tabIndex={-1} role="alert" className="field-error">{error}</p>}
    </form>
  );
}

export function TransportSearchEditor({ places, routes, initial = defaultTransportCriteria, charter }: TransportSearchFormProps) {
  const [open, setOpen] = useState(false);
  const from = places.find(({ id }) => id === initial.origin)?.label ?? "Any pickup";
  const to = places.find(({ id }) => id === initial.destination)?.label ?? "Any drop-off";

  return (
    <Sheet open={open} onOpenChange={setOpen}>
      <div className="grid min-w-0 grid-cols-[minmax(0,1fr)_auto] items-center gap-x-2 gap-y-1 rounded-xl border bg-card p-3 sm:px-4">
        <p className="flex flex-wrap items-center gap-x-1.5 text-label font-semibold">
          <span>{from}</span><ArrowRight className="size-4 shrink-0 text-muted-foreground" aria-hidden /><span className="sr-only">to</span><span>{to}</span>
        </p>
        <p className="col-span-2 row-start-2 text-meta text-muted-foreground">
          {initial.fromDate ? formatTransportDate(initial.fromDate) : "Any date"}
          {initial.fromTime && ` · ${initial.fromTime} Nepal time`}
          {` · ${initial.passengers} ${initial.passengers === 1 ? "passenger" : "passengers"}`}
          {(charter || initial.bags > 0) && ` · ${initial.bags} ${initial.bags === 1 ? "bag" : "bags"}`}
        </p>
        <SheetTrigger asChild><Button type="button" size="sm" variant="outline" className="col-start-2 row-start-1">Edit search</Button></SheetTrigger>
      </div>
      <SheetContent side="bottom" className="max-h-[90dvh] overscroll-contain">
        <SheetHeader className="mx-auto w-full max-w-6xl pb-0">
          <SheetTitle>{charter ? "Edit charter search" : "Edit transport search"}</SheetTitle>
          <SheetDescription>Choose a one-way route and your travel preferences.</SheetDescription>
        </SheetHeader>
        <div className="mx-auto w-full max-w-6xl px-4 pb-[max(1rem,env(safe-area-inset-bottom))] sm:px-6">
          <TransportSearchForm places={places} routes={routes} initial={initial} charter={charter} requireRoute={false} onSubmitted={() => setOpen(false)} />
        </div>
      </SheetContent>
    </Sheet>
  );
}
