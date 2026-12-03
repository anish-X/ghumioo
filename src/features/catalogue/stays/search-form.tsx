"use client";

import { useState, useTransition } from "react";
import { format, parseISO } from "date-fns";
import { Search } from "lucide-react";
import { useRouter } from "next/navigation";
import type { DateRange } from "react-day-picker";
import { DateRangeSelector, GuestSelector } from "@/components/search/date-and-guest-selectors";
import { SearchInput } from "@/components/search/search-fields";
import { Button } from "@/components/ui/button";
import { normalizeMarketplaceQuery } from "@/config/marketplace-navigation";
import {
  defaultStayCriteria, maxStayGuests, maxStayRooms, staySearchHref, stayToday, validStayDates, type StayCriteria,
} from "./search";

export function StaySearchForm({
  path, initial = defaultStayCriteria, destinationLabel = "",
}: { path: string; initial?: StayCriteria; destinationLabel?: string }) {
  const router = useRouter();
  const [pending, startTransition] = useTransition();
  const [query, setQuery] = useState(initial.q || destinationLabel);
  const [dates, setDates] = useState<DateRange | undefined>(() => initial.fromDate ? {
    from: parseISO(initial.fromDate), to: parseISO(initial.toDate),
  } : undefined);
  const [guests, setGuests] = useState({ adults: initial.adults, children: initial.children, rooms: initial.rooms });
  const [error, setError] = useState("");

  return (
    <form role="search" aria-label="Search hotels and stays" aria-busy={pending}
      className="grid items-end gap-3 rounded-xl border bg-card p-3 text-foreground sm:grid-cols-2 sm:p-4 lg:grid-cols-[minmax(0,1.2fr)_minmax(0,1fr)_minmax(0,0.85fr)_auto]"
      onSubmit={(event) => {
        event.preventDefault();
        const fromDate = dates?.from ? format(dates.from, "yyyy-MM-dd") : "";
        const toDate = dates?.to ? format(dates.to, "yyyy-MM-dd") : "";
        if (!validStayDates(fromDate, toDate)) {
          setError("Choose a check-in from today onward and a later check-out.");
          return;
        }
        const { adults, children, rooms = 1 } = guests;
        if (rooms > adults) {
          setError("Choose at least one adult for each room.");
          return;
        }
        const q = normalizeMarketplaceQuery(query);
        startTransition(() => router.push(staySearchHref(path, {
          ...initial, fromDate, toDate, adults, children, rooms,
          q: q === destinationLabel ? "" : q,
          destination: q === destinationLabel ? initial.destination : "",
        })));
      }}>
      <SearchInput label="Destination or property" value={query} onChange={setQuery} placeholder="City, area, landmark or property" />
      <DateRangeSelector value={dates} earliest={parseISO(stayToday())} onChange={(next) => { setDates(next); setError(""); }} />
      <GuestSelector value={guests} onChange={(next) => { setGuests({ ...next, rooms: next.rooms ?? 1 }); setError(""); }}
        maxGuests={maxStayGuests} maxRooms={maxStayRooms} />
      <Button size="lg" type="submit" disabled={pending}><Search aria-hidden />{pending ? "Searching…" : "Search stays"}</Button>
      {error && <p role="alert" className="col-span-full field-error">{error}</p>}
    </form>
  );
}
