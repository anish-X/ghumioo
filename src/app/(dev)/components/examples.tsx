"use client";

import { useState } from "react";
import type { DateRange } from "react-day-picker";
import { categories } from "@/config/categories";
import { destinations, filters, sorting } from "@/data/fixtures/marketplace/content";
import { Button } from "@/components/ui/button";
import { WishlistButton } from "@/components/marketplace/wishlist-button";
import { DestinationSelector } from "@/components/search/destination-selector";
import { DateRangeSelector, DateSelector, GuestSelector, type GuestSelection } from "@/components/search/date-and-guest-selectors";
import { FilterChip, FilterSidebar } from "@/components/search/filters";
import { CategorySelector, SearchBar, SearchInput, SortDropdown } from "@/components/search/search-fields";
import { EmptyState, ErrorState } from "@/components/states/states";

const categoryOptions = categories.map(({ id, name }) => ({ id, label: name }));
const firstDemoDate = new Date(2030, 9, 1);

export function WishlistExample({ title }: { title: string }) {
  const [saved, setSaved] = useState(false);
  return <WishlistButton title={title} saved={saved} onSavedChange={setSaved} />;
}

export function SearchExamples() {
  const [query, setQuery] = useState("");
  const [destination, setDestination] = useState("");
  const [category, setCategory] = useState("");
  const [date, setDate] = useState<Date>();
  const [range, setRange] = useState<DateRange>();
  const [guests, setGuests] = useState<GuestSelection>({ adults: 2, children: 0, rooms: 1 });
  const [message, setMessage] = useState("");

  return (
    <div className="space-y-4">
      <SearchBar label="Component search preview" submitLabel="Preview search"
        onSubmit={(event) => {
          event.preventDefault();
          const city = destinations.find(({ id }) => id === destination)?.label;
          const categoryName = categoryOptions.find(({ id }) => id === category)?.label;
          const criteria = [query.trim(), city, categoryName, `${guests.adults + guests.children} guests`].filter(Boolean).join(" · ");
          setMessage(`Preview submitted · ${criteria}`);
        }}>
        <SearchInput label="Keyword" placeholder="Try a walking tour" value={query} onChange={setQuery} />
        <DestinationSelector options={destinations} value={destination} onChange={setDestination} />
        <CategorySelector value={category} onChange={setCategory} options={categoryOptions} placeholder="All categories" />
        <DateSelector value={date} onChange={setDate} earliest={firstDemoDate} />
        <DateRangeSelector value={range} onChange={setRange} earliest={firstDemoDate} />
        <GuestSelector value={guests} onChange={setGuests} />
      </SearchBar>
      <p role="status" className="min-h-5 text-label text-muted-foreground">{message}</p>
    </div>
  );
}

const filterOptions = filters.flatMap(({ options }) => [...options]);

export function FilterExamples() {
  const [selected, setSelected] = useState<string[]>([]);
  const [sort, setSort] = useState("recommended");

  return (
    <div className="grid items-start gap-4 lg:grid-cols-[16rem_minmax(0,1fr)]">
      <FilterSidebar groups={filters} selected={selected} onChange={setSelected} />
      <div className="flex flex-wrap items-end gap-4 rounded-xl border bg-card p-4">
        <div className="min-w-48">
          <SortDropdown options={sorting} value={sort} onChange={setSort} />
        </div>
        <div className="flex flex-wrap gap-2" aria-label="Applied filters" role="group">
          {filterOptions.filter(({ id }) => selected.includes(id)).map(({ id, label }) => (
            <FilterChip key={id} label={label} removable onClick={() => setSelected(selected.filter((entry) => entry !== id))} />
          ))}
          {selected.length === 0 && (
            <FilterChip label="Culture" onClick={() => setSelected(["cultural"])} />
          )}
        </div>
        <p role="status" className="w-full text-meta text-muted-foreground">
          {selected.length === 0 ? "No filters applied" : `${selected.length} ${selected.length === 1 ? "filter" : "filters"} applied`}
        </p>
      </div>
    </div>
  );
}

export function RecoveryExamples() {
  const [retried, setRetried] = useState(false);

  return (
    <>
      <EmptyState title="No matching experiences"
        description="Change a destination or remove a filter to broaden the search."
        action={<Button asChild variant="outline"><a href="#search">Review search</a></Button>} />
      {retried ? (
        <EmptyState title="Preview recovered" description="The retry action restored this example." />
      ) : (
        <ErrorState title="Search could not load"
          description="The preview simulates a temporary loading error."
          action={<Button type="button" variant="outline" onClick={() => setRetried(true)}>Try again</Button>} />
      )}
    </>
  );
}
