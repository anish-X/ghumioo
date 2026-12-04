"use client";

import { useState, useTransition } from "react";
import { format, parseISO } from "date-fns";
import { Search } from "lucide-react";
import { useRouter } from "next/navigation";
import type { DateRange } from "react-day-picker";
import { DateRangeSelector, GuestSelector } from "@/components/search/date-and-guest-selectors";
import { Button } from "@/components/ui/button";
import { ResultsEditor } from "@/components/search/results-editor";
import { normalizeMarketplaceQuery } from "@/config/marketplace-navigation";
import { cn } from "@/lib/utils";
import { StayDestinationInput, type StaySuggestion } from "./destination-input";
import { stayPartyError } from "./selection";
import {
  defaultStayCriteria, formatStayDate, maxStayGuests, maxStayRooms, staySearchHref, stayToday, validStayDates, type StayCriteria,
} from "./search";
import type { StayPreference } from "./types";

type StayFieldsProps = { preference: StayPreference; onChange: (preference: StayPreference) => void };

export function StayDateField({ preference, onChange }: StayFieldsProps) {
  const value = preference.fromDate ? {
    from: parseISO(preference.fromDate), to: preference.toDate ? parseISO(preference.toDate) : undefined,
  } : undefined;

  function change(range: DateRange | undefined) {
    onChange({
      ...preference, fromDate: range?.from ? format(range.from, "yyyy-MM-dd") : "", toDate: range?.to ? format(range.to, "yyyy-MM-dd") : "",
    });
  }

  return <DateRangeSelector value={value} earliest={parseISO(stayToday())} onChange={change} accommodation />;
}

export function StayGuestField({ preference, onChange }: StayFieldsProps) {
  return <GuestSelector value={preference} onChange={(next) => onChange({ ...preference, ...next, rooms: next.rooms ?? 1 })}
    maxGuests={maxStayGuests} maxRooms={maxStayRooms} accommodation />;
}

interface StaySearchFormProps {
  path: string;
  initial?: StayCriteria;
  destinationLabel?: string;
  suggestions: readonly StaySuggestion[];
  compact?: boolean;
  afterSubmit?: () => void;
}

export function StaySearchForm({
  path, initial = defaultStayCriteria, destinationLabel = "", suggestions, compact, afterSubmit,
}: StaySearchFormProps) {
  const router = useRouter();
  const [pending, startTransition] = useTransition();
  const [query, setQuery] = useState(initial.q || destinationLabel);
  const [destination, setDestination] = useState({ id: initial.destination, label: destinationLabel });
  const [preference, setPreference] = useState<StayPreference>(initial);
  const [error, setError] = useState("");

  return (
    <form role="search" aria-label="Search hotels and stays" aria-busy={pending}
      className={cn("grid min-w-0 items-end gap-2 rounded-xl bg-card text-foreground",
        compact ? "sm:grid-cols-2"
          : "border p-3 sm:grid-cols-2 sm:p-4 lg:grid-cols-[minmax(0,1.1fr)_minmax(0,1.15fr)_minmax(0,1fr)_auto]")}
      onSubmit={(event) => {
        event.preventDefault();
        if (!validStayDates(preference.fromDate, preference.toDate)) {
          setError("Choose a check-in from today onward and a later check-out.");
          return;
        }
        const occupancyError = stayPartyError(preference);
        if (occupancyError) {
          setError(occupancyError);
          return;
        }
        setError("");
        const q = destination.id && query === destination.label ? "" : normalizeMarketplaceQuery(query);
        const next = staySearchHref(path, { ...initial, ...preference, q, destination: destination.id });
        startTransition(() => router.push(next));
        afterSubmit?.();
      }}>
      <StayDestinationInput value={query} suggestions={suggestions}
        onChange={(value) => { setQuery(value); setDestination({ id: "", label: "" }); }}
        onSelect={(option) => {
          setQuery(option.name);
          setDestination({ id: option.kind === "Destination" ? option.id : "", label: option.name });
        }} />
      <StayDateField preference={preference} onChange={(next) => { setPreference(next); setError(""); }} />
      <StayGuestField preference={preference} onChange={(next) => { setPreference(next); setError(""); }} />
      <Button className="h-14 px-5" type="submit" disabled={pending}><Search aria-hidden />{pending ? "Searching…" : "Search stays"}</Button>
      {error && <p role="alert" className="col-span-full field-error">{error}</p>}
    </form>
  );
}

export function StayResultsSearch(props: StaySearchFormProps & { initial: StayCriteria }) {
  const { q, fromDate, toDate, adults, rooms, children } = props.initial;
  const dates = fromDate && toDate ? `${formatStayDate(fromDate)} – ${formatStayDate(toDate)}` : "Any dates";
  const guests = adults + children;

  return (
    <ResultsEditor summary={[q, props.destinationLabel].filter(Boolean).join(" · ") || "All destinations"}
      preferences={`${dates} · ${guests} ${guests === 1 ? "guest" : "guests"} · ${rooms} ${rooms === 1 ? "room" : "rooms"}`}
      title="Edit stay search" description="Update your destination, dates and party.">
      {(close) => <StaySearchForm {...props} key={JSON.stringify(props.initial)} afterSubmit={close} compact />}
    </ResultsEditor>
  );
}
