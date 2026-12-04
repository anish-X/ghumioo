"use client";

import { useId, useState, useTransition } from "react";
import { format, parseISO } from "date-fns";
import { Search } from "lucide-react";
import { useRouter } from "next/navigation";
import type { MobilityCategory } from "@/config/categories";
import { DateSelector } from "@/components/search/date-and-guest-selectors";
import { DestinationSelector } from "@/components/search/destination-selector";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { defaultMobilityCriteria, mobilityError, mobilityHref, mobilityLimits, mobilityToday, type MobilityCriteria } from "./search";
import type { MobilityPlace } from "./types";

function NumberField({ label, value, min, max, onChange }: {
  label: string; value: number; min: number; max: number; onChange: (v: number) => void;
}) {
  const id = useId();
  return (
    <div className="grid min-w-0 content-start gap-2">
      <label htmlFor={id} className="field-label">{label}</label>
      <Input id={id} type="number" inputMode="numeric" min={min} max={max} step="1" density="search"
        required value={value} onChange={(event) => onChange(Number(event.target.value))} />
    </div>
  );
}

function TimeFields({ title, date, time, onDate, onTime }: {
  title: string; date: string; time: string; onDate: (v: string) => void; onTime: (v: string) => void;
}) {
  const id = useId();
  const parsed = date ? parseISO(date) : undefined;
  return (
    <div className="grid min-w-0 grid-cols-[minmax(0,1fr)_minmax(0,0.85fr)] gap-2">
      <DateSelector label={`${title} date`} value={parsed && !Number.isNaN(parsed.getTime()) ? parsed : undefined} earliest={parseISO(mobilityToday())}
        onChange={(value) => onDate(value ? format(value, "yyyy-MM-dd") : "")} />
      <div className="grid min-w-0 content-start gap-2">
        <label htmlFor={id} className="field-label">{title} time</label>
        <Input id={id} type="time" density="search" className="w-full" value={time} onChange={(event) => onTime(event.target.value)} />
      </div>
    </div>
  );
}

export function MobilitySearchForm({ category, places, initial = defaultMobilityCriteria }: {
  category: MobilityCategory; places: readonly MobilityPlace[]; initial?: MobilityCriteria;
}) {
  const router = useRouter();
  const [criteria, setCriteria] = useState(initial);
  const [error, setError] = useState("");
  const [pending, startTransition] = useTransition();
  const group = category.template === "group-transport";
  const limits = mobilityLimits(category.template);
  const path = category.searchRoute;

  function update<K extends keyof MobilityCriteria>(key: K, value: MobilityCriteria[K]) {
    setCriteria((current) => ({ ...current, [key]: value }));
    setError("");
  }

  return (
    <form role="search" aria-label={`Search ${category.name}`} aria-busy={pending}
      className="grid gap-3 rounded-xl border bg-card p-3 text-foreground sm:p-4"
      onSubmit={(event) => {
        event.preventDefault();
        const issue = mobilityError(criteria);
        if (issue) {
          setError(issue);
          return;
        }
        startTransition(() => router.push(mobilityHref(path, { ...criteria, filters: initial.filters, sort: initial.sort })));
      }}>
      <div className="grid grid-cols-2 items-end gap-3 max-sm:[&>div:first-child]:col-span-2 max-sm:[&>div:nth-child(2)]:col-span-2 lg:grid-cols-[minmax(0,1.3fr)_minmax(0,1.3fr)_minmax(0,0.7fr)_minmax(0,0.9fr)]">
        <DestinationSelector label="Pickup location" placeholder="Choose pickup" options={places} value={criteria.origin}
          onChange={(id) => update("origin", id)} />
        <DestinationSelector label="Drop-off location" placeholder="Choose drop-off" options={places} value={criteria.destination}
          onChange={(id) => update("destination", id)} />
        <NumberField label={group ? "Group size" : "Passengers"} min={1} max={limits.passengers}
          value={criteria.passengers} onChange={(v) => update("passengers", v)} />
        <NumberField label="Luggage items" min={0} max={limits.bags} value={criteria.bags} onChange={(v) => update("bags", v)} />
      </div>
      <div className="grid items-start gap-3 lg:grid-cols-[minmax(0,1fr)_auto]">
        <details className="rounded-lg border px-3" open={initial.fromDate || initial.fromTime ? true : undefined}>
          <summary className="focus-ring cursor-pointer rounded-sm py-3 text-label font-semibold">
            Pickup date and time <span className="font-normal text-muted-foreground">· Nepal time</span>
          </summary>
          <div className="grid gap-3 pb-3 sm:grid-cols-2">
            <TimeFields title="Pickup" date={criteria.fromDate} time={criteria.fromTime}
              onDate={(v) => update("fromDate", v)} onTime={(v) => update("fromTime", v)} />
          </div>
        </details>
        <Button type="submit" className="sm:justify-self-start" disabled={pending}>
          <Search aria-hidden /> {pending ? "Searching…" : group ? "Search charters" : "Search rides"}
        </Button>
      </div>
      {error && <p role="alert" className="field-error">{error}</p>}
    </form>
  );
}
