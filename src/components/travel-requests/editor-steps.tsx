"use client";

import { useEffect, useId, useState } from "react";
import { ArrowDown, ArrowUp, CalendarDays, LockKeyhole, Plus, X } from "lucide-react";
import { ServiceFields } from "@/components/authenticated/service-fields";
import { Quantity, Segmented } from "@/components/authenticated/fields";
import type { DateRange } from "react-day-picker";
import { Calendar } from "@/components/ui/calendar";
import { Dialog, DialogClose, DialogContent, DialogDescription, DialogTitle, DialogTrigger } from "@/components/ui/dialog";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { categories, type CategoryId } from "@/config/categories";
import { formatTransportDate } from "@/features/catalogue/transport/search";
import { charterItineraryLabels } from "@/features/catalogue/charters/quotation";
import { serviceContracts } from "@/features/service-scope/contract";
import { serviceLocationLabels } from "@/features/geographic-matching/service-location";
import { allocatedBudget, placeValue, tripDays, type DraftPlace, type RequestDraft, type ServiceDraft } from "@/features/travel-requests/draft";
import { budgetToMinor, formatRequestBudget, maxBudgetMinor, maxDuration, maxTravellers, requestBudgetModes } from "@/features/travel-requests/planning";
import { ServiceScheduleFields } from "./service-schedule";
import { Choice, Field, PlaceField, TextField } from "./draft-fields";

type Patch = (patch: Partial<RequestDraft>) => void;
const blankPlace = (): DraftPlace => ({ known: "", custom: "" });
const localDate = (value: string) => value ? new Date(`${value}T12:00:00`) : undefined;
const dateValue = (date: Date | undefined) => date
  ? [date.getFullYear(), date.getMonth() + 1, date.getDate()].map((value) => String(value).padStart(2, "0")).join("-") : "";

function TripDates({ draft, update, today }: { draft: RequestDraft; update: Patch; today: string }) {
  const id = useId();
  const [range, setRange] = useState<DateRange>();
  const earliest = localDate(today);
  const formatted = draft.departure ? formatTransportDate(draft.departure) : "";
  const label = formatted ? draft.returnDate ? `${formatted} – ${formatTransportDate(draft.returnDate)}` : `From ${formatted}` : "Choose dates";

  function apply() {
    const departure = dateValue(range?.from);
    update({ departure, returnDate: dateValue(range?.to), ...(!departure ? { departureTime: "" } : {}) });
  }

  return <div className="space-y-1.5">
    <p id={`${id}-label`} className="text-label font-semibold">Travel date range</p>
    <Dialog onOpenChange={(open) => {
      if (open) setRange(draft.departure ? { from: localDate(draft.departure), to: localDate(draft.returnDate) } : undefined);
    }}>
      <DialogTrigger asChild>
        <Button type="button" variant="outline" aria-labelledby={`${id}-label ${id}-value`}
          className="h-auto min-h-11 w-full justify-start whitespace-normal px-3 text-left text-label">
          <CalendarDays aria-hidden /><span id={`${id}-value`}>{label}</span>
        </Button>
      </DialogTrigger>
      <DialogContent className="max-w-sm gap-3 p-3 sm:p-4">
        <div className="space-y-1">
          <DialogTitle>Travel date range</DialogTitle>
          <DialogDescription>Choose a departure and optional return date.</DialogDescription>
        </div>
        <Calendar mode="range" min={1} max={maxDuration - 1} resetOnSelect selected={range} onSelect={setRange}
          defaultMonth={range?.from ?? earliest} today={earliest} disabled={earliest ? { before: earliest } : undefined}
          className="mx-auto p-0 [--cell-size:min(2.5rem,calc((100vw_-_4rem)/7))]" />
        <div className="flex flex-wrap justify-between gap-2">
          <Button type="button" variant="ghost" size="sm" onClick={() => setRange(undefined)}>Clear dates</Button>
          <DialogClose asChild><Button type="button" size="sm" onClick={apply}>Apply dates</Button></DialogClose>
        </div>
      </DialogContent>
    </Dialog>
  </div>;
}

function AdditionalPlaces({ label, places, limit, change }: {
  label: string; places: DraftPlace[]; limit: number; change: (places: DraftPlace[]) => void;
}) {
  return <div className="space-y-2">
    {places.map((place, index) => <div key={index} className="flex items-end gap-2">
      <div className="min-w-0 flex-1"><PlaceField label={`${label} ${index + 1}`} value={place}
        change={(value) => change(places.map((item, position) => position === index ? value : item))} /></div>
      <Button type="button" variant="ghost" size="icon-sm" aria-label={`Remove ${label.toLowerCase()} ${index + 1}`}
        onClick={() => change(places.filter((_, position) => position !== index))}><X aria-hidden /></Button>
    </div>)}
    <Button type="button" size="sm" variant="outline" disabled={places.length >= limit} onClick={() => change([...places, blankPlace()])}>
      <Plus aria-hidden /> Add {label.toLowerCase()}
    </Button>
  </div>;
}

export function EssentialsStep({ draft, update, today, startingLocationOptional }: {
  draft: RequestDraft; update: Patch; today: string; startingLocationOptional: boolean;
}) {
  return (
    <div className="space-y-6">
      <section className="space-y-3" aria-labelledby="trip-locations">
        <h3 id="trip-locations" className="text-card-title font-title">Where are you going?</h3>
        <div className="grid gap-3 sm:grid-cols-2">
          <PlaceField label={startingLocationOptional ? "Starting location (optional)" : "Starting location"} value={draft.startingLocation}
            change={(startingLocation) => update({ startingLocation })} />
          <PlaceField label="Primary destination" value={draft.destination} change={(destination) => update({ destination })} />
        </div>
        <AdditionalPlaces label="Additional destination" places={draft.additionalDestinations ?? []} limit={8}
          change={(additionalDestinations) => update({ additionalDestinations })} />
      </section>

      <section className="space-y-3 border-t pt-5" aria-labelledby="trip-dates">
        <h3 id="trip-dates" className="text-card-title font-title">When do you want to travel?</h3>
        <Segmented label="Travel dates" options={[["flexible", "Flexible dates"], ["exact", "Fixed dates"]]}
          value={draft.dateMode} change={(dateMode) => update(dateMode === "exact"
            ? { dateMode } : { dateMode, departure: "", departureTime: "", returnDate: "" })} />
        <div className="grid items-start gap-3 sm:grid-cols-2">
          {draft.dateMode === "exact" && <>
            <TripDates draft={draft} update={update} today={today} />
            <Field label="Preferred time (Nepal time)"><Input className="h-11" type="time" disabled={!draft.departure} value={draft.departureTime}
              onChange={(event) => update({ departureTime: event.currentTarget.value })} /></Field>
          </>}
          {draft.returnDate ? <p className="self-center text-label font-semibold">{tripDays(draft)} days including departure and return</p> : (
            <Field label="Duration (days)"><Input className="h-11" type="number" min={1} max={maxDuration} value={draft.duration ?? ""}
              onChange={(event) => update({ duration: event.currentTarget.value ? Number(event.currentTarget.value) : null })} /></Field>
          )}
        </div>
      </section>

      <section className="space-y-3 border-t pt-5" aria-labelledby="trip-party">
        <h3 id="trip-party" className="text-card-title font-title">Who’s travelling?</h3>
        <div className="grid gap-3 sm:grid-cols-2">
          <Quantity label="Adults" value={draft.adults} minimum={1} maximum={maxTravellers - draft.children} change={(adults) => update({ adults })} />
          <Quantity label="Children" value={draft.children} maximum={maxTravellers - draft.adults} change={(children) => update({ children })} />
        </div>
      </section>
    </div>
  );
}

export function ServicesStep({ draft, update, serviceMatching, today }: {
  draft: RequestDraft; update: Patch; serviceMatching: boolean; today: string;
}) {
  const [expanded, setExpanded] = useState<CategoryId | null>(draft.services[0]?.category ?? null);
  return (
    <div className="space-y-4">
      <section className="space-y-2 border-t pt-4" aria-labelledby="selected-services">
        <h3 id="selected-services" className="text-card-title font-title">Selected services ({draft.services.length})</h3>
        {draft.services.length > 1 && <p className="text-label text-muted-foreground">Open each service to set the location and requirements.</p>}
        {draft.services.map((service) => {
          const category = categories.find(({ id }) => id === service.category)!;
          const contract = serviceContracts[service.category];
          const edit = (change: Partial<ServiceDraft>) => update({
            services: draft.services.map((line) => line.category === service.category ? { ...line, ...change } : line),
          });
          const show = expanded === service.category;
          return <details key={service.category} open={show} className="min-w-0 rounded-xl border">
            <summary className="focus-ring min-h-12 cursor-pointer rounded-xl px-3 py-3 text-label font-semibold"
              onClick={(event) => { event.preventDefault(); setExpanded(show ? null : service.category); }}>
              <span className="ml-1 wrap-anywhere">{category.name}</span>
              <span className="ml-2 font-normal text-muted-foreground">{service.quantity} · {service.required ? "Must-have" : "Optional"}</span>
            </summary>
            {show && <div className="space-y-4 border-t p-3 sm:p-4">
              <div className="grid gap-3 sm:grid-cols-2">
                {service.category === "tours-experiences" ? <p className="self-center text-label">Tour quantity follows the number of participants for this service.</p>
                  : <Quantity label={contract.unit} value={service.quantity} minimum={1} maximum={maxTravellers} change={(quantity) => edit({ quantity })} />}
                <Segmented label="Priority" options={[["required", "Must-have"], ["optional", "Optional"]]}
                  value={service.required ? "required" : "optional"} change={(priority) => edit({ required: priority === "required" })} />
              </div>
              <ServiceFields category={service.category} audience="request" value={service.attributes ?? {}} change={(attributes) => edit({ attributes })} />
              {serviceMatching && <div className="space-y-2">
                <PlaceField label={serviceLocationLabels[service.category]} value={service.matchingLocation ?? blankPlace()}
                  change={(matchingLocation) => edit({ matchingLocation })} />
                <p className="text-label text-muted-foreground">Choose the locality where you need this service.</p>
              </div>}
              {(service.category === "transport" || service.category === "bus-rentals" || !serviceMatching) && <AdditionalPlaces label={serviceMatching ? "Other service stop" : "Service location"}
                places={service.locations ?? []} limit={4} change={(locations) => edit({ locations })} />}
              {serviceMatching && <ServiceScheduleFields service={service} draft={draft} today={today} change={schedule => edit({ schedule })} />}
              <Field label={`${contract.preference} (optional)`}><Input className="h-11" value={service.preference} maxLength={100}
                onChange={(event) => edit({ preference: event.currentTarget.value })} /></Field>
              <TextField label="Service notes (optional)" value={service.details} limit={500} change={(details) => edit({ details })} />
            </div>}
          </details>;
        })}
      </section>
    </div>
  );
}

export function ItineraryStep({ draft, update }: { draft: RequestDraft; update: Patch }) {
  const [stopKeys, setStopKeys] = useState(() => draft.stops.map((_, index) => index));
  const [nextKey, setNextKey] = useState(draft.stops.length);
  const [focusStop, setFocusStop] = useState<{ key: number; position: number }>();
  const stopPrefix = useId();
  useEffect(() => {
    if (focusStop) document.getElementById(`${stopPrefix}-${focusStop.key}`)?.focus();
  }, [focusStop, stopPrefix]);
  const hasTravel = draft.services.some(({ category }) => ["transport", "bus-rentals", "self-drive-cars", "bike-scooter-rentals"].includes(category));
  const hasStays = draft.services.some(({ category }) => category === "hotels-stays");
  const hasCharter = draft.services.some(({ category }) => category === "bus-rentals");
  const mode = draft.itineraryMode ?? (draft.stops.length ? "planned" : "flexible");
  function editStop(index: number, change: Partial<RequestDraft["stops"][number]>) {
    update({ stops: draft.stops.map((stop, i) => i === index ? { ...stop, ...change } : stop) });
  }
  function reorder(index: number, offset: number) {
    const target = index + offset;
    const stops = [...draft.stops];
    const keys = [...stopKeys];
    const current = stops[index];
    const destination = stops[target];
    const currentKey = keys[index];
    const destinationKey = keys[target];
    if (!current || !destination || currentKey === undefined || destinationKey === undefined) return;
    [stops[index], stops[target]] = [destination, current];
    [keys[index], keys[target]] = [destinationKey, currentKey];
    setStopKeys(keys);
    setFocusStop({ key: currentKey, position: target });
    update({ stops });
  }
  return (
    <div className="space-y-5">
      <Segmented label="Itinerary" options={[["flexible", "Ask for suggestions"], ["planned", "Plan my stops"]]} value={mode}
        change={(itineraryMode) => update({ itineraryMode })} />
      <p className="text-label text-muted-foreground">{mode === "flexible"
        ? "Leave the route open for future supplier suggestions. You can still include places you want to visit."
        : "Arrange the stops in the order you want to visit. Set a trip day when you know it."}</p>
      <ol className="space-y-3">
        {draft.stops.map((stop, index) => <li key={stopKeys[index]} className="min-w-0 space-y-3 rounded-xl border p-3 sm:p-4">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <h3 id={`${stopPrefix}-${stopKeys[index]}`} tabIndex={-1} className="text-card-title font-title">Stop {index + 1}{placeValue(stop.location) ? "" : " · Location needed"}</h3>
            <div className="flex gap-1">
              <Button type="button" variant="ghost" size="icon-sm" aria-label={`Move stop ${index + 1} up`} disabled={!index} onClick={() => reorder(index, -1)}><ArrowUp aria-hidden /></Button>
              <Button type="button" variant="ghost" size="icon-sm" aria-label={`Move stop ${index + 1} down`} disabled={index === draft.stops.length - 1} onClick={() => reorder(index, 1)}><ArrowDown aria-hidden /></Button>
              <Button type="button" variant="ghost" size="icon-sm" aria-label={`Remove stop ${index + 1}`} onClick={() => {
                setStopKeys(stopKeys.filter((_, i) => i !== index));
                update({ stops: draft.stops.filter((_, i) => i !== index) });
              }}><X aria-hidden /></Button>
            </div>
          </div>
          <div className="grid gap-3 sm:grid-cols-[minmax(0,1fr)_9rem]">
            <PlaceField label={`Stop ${index + 1} location`} value={stop.location} change={(location) => editStop(index, { location })} />
            <Field label="Trip day (optional)"><Input className="h-11" type="number" min={1} max={maxDuration} value={stop.day ?? ""}
              onChange={(event) => editStop(index, { day: event.currentTarget.value ? Number(event.currentTarget.value) : null })} /></Field>
          </div>
          <TextField label="Stop details (optional)" value={stop.details} change={(details) => editStop(index, { details })} />
        </li>)}
      </ol>
      <span className="sr-only" aria-live="polite">{focusStop ? `Stop moved to position ${focusStop.position + 1}.` : ""}</span>
      <Button variant="outline" type="button" size="sm" disabled={draft.stops.length >= 12} onClick={() => {
        setStopKeys([...stopKeys, nextKey]);
        setNextKey(nextKey + 1);
        update({ stops: [...draft.stops, { location: blankPlace(), day: null, details: "" }] });
      }}><Plus aria-hidden /> Add an itinerary stop</Button>
      <section className="space-y-3 border-t pt-4" aria-labelledby="trip-preferences">
        <h3 id="trip-preferences" className="text-card-title font-title">Travel preferences</h3>
        {(hasTravel || draft.transport) && <TextField label="Transportation preferences (optional)" value={draft.transport} limit={500} change={(transport) => update({ transport })} />}
        {(hasStays || draft.accommodation) && <TextField label="Accommodation preferences (optional)" value={draft.accommodation} limit={500} change={(accommodation) => update({ accommodation })} />}
        {hasCharter && <div className="grid gap-3 sm:grid-cols-3">
          <Field label="Charter itinerary"><Choice value={draft.routeType}
            onChange={(event) => update({ routeType: event.currentTarget.value as RequestDraft["routeType"] })}>
            <option value="">Decide later</option>
            {Object.entries(charterItineraryLabels).map(([id, label]) => <option key={id} value={id}>{label}</option>)}
          </Choice></Field>
          <Field label="Vehicle class"><Choice value={draft.vehicle}
            onChange={(event) => update({ vehicle: event.currentTarget.value as RequestDraft["vehicle"] })}>
            <option value="">Decide later</option><option value="coach">Coach</option><option value="minibus">Minibus</option>
          </Choice></Field>
          <Field label="Luggage count"><Input className="h-11" type="number" min={0} max={200} value={draft.luggage ?? ""}
            onChange={(event) => update({ luggage: event.currentTarget.value ? Number(event.currentTarget.value) : null })} /></Field>
        </div>}
        <TextField label="Special requirements (optional)" value={draft.requirements} limit={800} change={(requirements) => update({ requirements })} />
      </section>
      <details className="rounded-xl border px-3" open={draft.notes || draft.pickup || draft.dropoff ? true : undefined}>
        <summary className="focus-ring min-h-11 cursor-pointer py-3 text-label font-semibold">
          <LockKeyhole aria-hidden className="mx-1 inline size-4" /> Private details
        </summary>
        <div className="space-y-3 border-t py-3">
          <p className="text-label text-muted-foreground">Exact addresses and personal notes are kept in your account.</p>
          {(hasTravel || draft.pickup || draft.dropoff) && <div className="grid gap-3 sm:grid-cols-2">
            <TextField label="Pickup details (optional)" value={draft.pickup} change={(pickup) => update({ pickup })} />
            <TextField label="Drop-off details (optional)" value={draft.dropoff} change={(dropoff) => update({ dropoff })} />
          </div>}
          <TextField label="Private notes" value={draft.notes} limit={1500} change={(notes) => update({ notes })} />
        </div>
      </details>
    </div>
  );
}

function MoneyField({ label, value, change }: { label: string; value: number | null; change: (amount: number | null) => void }) {
  const [raw, setRaw] = useState<string>();
  return (
    <Field label={label}>
      <span className="relative block">
        <span aria-hidden className="pointer-events-none absolute top-3 left-3 text-xs text-muted-foreground">NPR</span>
        <Input className="h-11 pl-12 tabular-nums" type="number" step="0.01" inputMode="decimal" min={0.01} max={maxBudgetMinor / 100}
          value={raw ?? (value === null ? "" : value / 100)}
          onChange={(event) => {
            const input = event.currentTarget;
            setRaw(input.value);
            input.setCustomValidity(input.value && budgetToMinor(input.value) === undefined ? "Enter a positive NPR amount with at most two decimals." : "");
            if (input.validity.valid) change(budgetToMinor(input.value) ?? null);
          }} />
      </span>
    </Field>
  );
}

export function BudgetStep({ draft, update }: { draft: RequestDraft; update: Patch }) {
  const allocated = allocatedBudget(draft);
  const remaining = draft.budgetMinor === null ? null : draft.budgetMinor - allocated;
  return (
    <div className="space-y-5">
      <p className="text-label text-muted-foreground">Set your planning budget in Nepali rupees. Any future quotations will have their own prices and terms.</p>
      <div className="grid gap-3 sm:grid-cols-2">
        <MoneyField label="Total trip budget (NPR)" value={draft.budgetMinor} change={(budgetMinor) => update({ budgetMinor })} />
        <Field label="Budget flexibility"><Choice value={draft.budgetMode}
          onChange={(event) => update({ budgetMode: event.currentTarget.value as RequestDraft["budgetMode"] })}>
          {Object.entries(requestBudgetModes).map(([id, label]) => <option key={id} value={id}>{label}</option>)}
        </Choice></Field>
      </div>
      <div aria-live="polite" className="grid gap-3 rounded-xl bg-muted p-4 text-label sm:grid-cols-3">
        <div><p className="text-xs text-muted-foreground">Allocated</p><p className="font-semibold">{formatRequestBudget(allocated)}</p></div>
        <div><p className="text-xs text-muted-foreground">{remaining !== null && remaining < 0 ? "Over budget" : "Remaining"}</p>
          <p className={`font-semibold ${remaining !== null && remaining < 0 ? "text-destructive" : ""}`}>{remaining === null ? "Set a total to compare" : formatRequestBudget(Math.abs(remaining))}</p></div>
        <div><p className="text-xs text-muted-foreground">Per traveller</p><p className="font-semibold">{draft.budgetMinor ? formatRequestBudget(Math.round(draft.budgetMinor / (draft.adults + draft.children))) : "Add a trip budget"}</p></div>
      </div>
      {!!draft.services.length && <fieldset className="min-w-0 space-y-3 border-t pt-3">
        <legend className="pr-2 text-card-title font-title">Service allocations (optional)</legend>
        <div className="grid gap-3 sm:grid-cols-2">
          {draft.services.map(({ category, budgetMinor }) => <MoneyField key={category}
            label={`${categories.find(({ id }) => id === category)?.name} (NPR)`}
            value={budgetMinor} change={(value) => update({ services: draft.services.map((line) => line.category === category ? { ...line, budgetMinor: value } : line) })} />)}
        </div>
      </fieldset>}
    </div>
  );
}
