"use client";

import { useId, useState, useTransition } from "react";
import { format, parseISO } from "date-fns";
import { ChevronDown } from "lucide-react";
import { useRouter } from "next/navigation";
import { DestinationSelector, type DestinationOption } from "@/components/search/destination-selector";
import { DateSelector, GuestSelector } from "@/components/search/date-and-guest-selectors";
import { ResultsEditor } from "@/components/search/results-editor";
import { SearchInput } from "@/components/search/search-fields";
import { Button } from "@/components/ui/button";
import { normalizeMarketplaceQuery } from "@/config/marketplace-navigation";
import { cn } from "@/lib/utils";
import {
  defaultExperienceCriteria, experienceSearchHref,
  maxExperienceGuests, type ExperienceCriteria,
} from "./search";
import { experienceTravelDay, isExperienceTravelDate } from "./packages";

interface ExperienceSearchFormProps {
  searchRoute: string;
  label: string;
  placeholder: string;
  destinations: readonly DestinationOption[];
  parkSearch: boolean;
  initial?: ExperienceCriteria;
  className?: string;
  onSubmitted?: () => void;
}

export function ExperienceSearchForm({
  searchRoute, label, placeholder, destinations, parkSearch, initial = defaultExperienceCriteria, className, onSubmitted,
}: ExperienceSearchFormProps) {
  const router = useRouter();
  const [pending, startTransition] = useTransition();
  const [q, setQuery] = useState(initial.q);
  const [destination, setDestination] = useState(initial.destination);
  const [date, setDate] = useState(initial.date ? parseISO(initial.date) : undefined);
  const [guests, setGuests] = useState({ adults: initial.adults, children: initial.children });
  const [showPreferences, setShowPreferences] = useState(false);
  const [dateError, setDateError] = useState(false);
  const preferencesId = useId();

  return (
    <form
      role="search"
      aria-label={label}
      aria-busy={pending}
      className={cn(
        "grid w-full max-w-(--container-search) grid-cols-[minmax(0,1fr)_auto] items-end gap-x-2 gap-y-3 rounded-xl border bg-card p-3 text-foreground sm:gap-x-3 sm:p-4 lg:grid-cols-[minmax(0,1fr)_minmax(0,1.5fr)_auto]",
        className,
      )}
      onSubmit={(event) => {
        event.preventDefault();
        const travelDate = date ? format(date, "yyyy-MM-dd") : "";
        if (travelDate && !isExperienceTravelDate(travelDate)) {
          setDateError(true);
          setShowPreferences(true);
          return;
        }
        startTransition(() => router.push(experienceSearchHref(searchRoute, {
          ...initial, q: normalizeMarketplaceQuery(q), destination, date: travelDate,
          adults: guests.adults, children: guests.children,
        })));
        onSubmitted?.();
      }}
    >
      <SearchInput label="What would you like to do?" value={q} onChange={setQuery} placeholder={placeholder} />
      <div className="col-span-full grid min-w-0 grid-cols-[minmax(0,1fr)_auto] items-end gap-2 sm:gap-3 lg:col-span-1">
        <DestinationSelector
          label={parkSearch ? "Park or reserve" : "Destination"}
          placeholder={parkSearch ? "All parks" : "Anywhere"}
          options={destinations}
          value={destination}
          onChange={setDestination}
        />
        <Button
          type="button"
          size="lg"
          variant="outline"
          aria-expanded={showPreferences}
          aria-controls={preferencesId}
          className="justify-between px-3 text-label sm:px-4"
          onClick={() => setShowPreferences(!showPreferences)}
        >
          Date &amp; guests <ChevronDown className={showPreferences ? "rotate-180" : undefined} aria-hidden />
        </Button>
      </div>
      <Button size="lg" type="submit" className="col-start-2 row-start-1 px-4 lg:col-start-3 lg:min-w-28" disabled={pending}>
        {pending ? "Searching…" : "Search"}
      </Button>
      <div id={preferencesId} hidden={!showPreferences} className="col-span-full border-t pt-3">
        <div className="grid gap-3 sm:max-w-xl sm:grid-cols-2">
          <DateSelector
            value={date}
            earliest={parseISO(experienceTravelDay())}
            onChange={(next) => { setDate(next); setDateError(false); }}
          />
          <GuestSelector value={guests} onChange={setGuests} maxGuests={maxExperienceGuests} />
        </div>
        <p className="mt-2 text-meta text-muted-foreground">Use the date to plan your trip. Preview results show example group limits.</p>
        {dateError && <p role="alert" className="mt-2 field-error">Choose today or a future travel date.</p>}
      </div>
    </form>
  );
}

export function ExperienceSearchEditor({ summary, preferences, ...props }: ExperienceSearchFormProps & {
  initial: ExperienceCriteria;
  summary: string;
  preferences: string;
}) {
  return (
    <ResultsEditor summary={summary} preferences={preferences} title="Edit experience search"
      description="Change your keyword, destination or travel preferences.">
      {(close) => <ExperienceSearchForm {...props} key={JSON.stringify(props.initial)}
        className="max-w-none border-0 p-0 sm:p-0" onSubmitted={close} />}
    </ResultsEditor>
  );
}
