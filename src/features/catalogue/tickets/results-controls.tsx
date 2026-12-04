"use client";

import { useId, useOptimistic, useRef, useState, useTransition, type ReactNode } from "react";
import { ArrowDownUp, List, MapPin, Search, SlidersHorizontal } from "lucide-react";
import { useRouter } from "next/navigation";
import type { DestinationOption } from "@/components/search/destination-selector";
import { FilterChip, FilterOptions, type FilterGroup } from "@/components/search/filters";
import { ResultsSortMenu } from "@/components/search/results-sort-menu";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle, DialogTrigger } from "@/components/ui/dialog";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Sheet, SheetClose, SheetContent, SheetDescription, SheetFooter, SheetHeader, SheetTitle, SheetTrigger } from "@/components/ui/sheet";
import { cn } from "@/lib/utils";
import { TicketSearchForm } from "./search-form";
import { ticketSearchHref, ticketSortOptions, type TicketCriteria } from "./search";

const touchControl = "h-touch min-w-0 justify-center gap-1 rounded-none px-1 text-xs font-medium touch-manipulation focus-visible:outline-offset-[-3px]";
const visitDate = new Intl.DateTimeFormat("en-GB", { dateStyle: "medium", timeZone: "Asia/Kathmandu" });

function TicketFilterSheet({ title, description, trigger, children }: {
  title: string;
  description: string;
  trigger: ReactNode;
  children: ReactNode;
}) {
  return (
    <Sheet>
      <SheetTrigger asChild>{trigger}</SheetTrigger>
      <SheetContent side="bottom" className="mx-auto max-h-[85dvh] max-w-xl gap-0 overflow-hidden sm:rounded-t-xl">
        <SheetHeader className="shrink-0 border-b px-5 py-4">
          <SheetTitle>{title}</SheetTitle>
          <SheetDescription>{description}</SheetDescription>
        </SheetHeader>
        {children}
      </SheetContent>
    </Sheet>
  );
}

function TicketFilterDraft({ groups, selected, onApply }: {
  groups: readonly FilterGroup[];
  selected: string[];
  onApply: (ids: string[]) => void;
}) {
  const visibleIds = groups.flatMap(({ options }) => options.map(({ id }) => id));
  const [draft, setDraft] = useState(() => selected.filter((id) => visibleIds.includes(id)));
  const outsideGroup = selected.filter((id) => !visibleIds.includes(id));

  return (
    <>
      <div className="min-h-0 overflow-y-auto overscroll-contain px-5 py-4">
        <FilterOptions groups={groups} selected={draft} onChange={setDraft} />
      </div>
      <SheetFooter className="grid shrink-0 grid-cols-2 gap-2 px-5 pt-3 pb-[max(0.75rem,env(safe-area-inset-bottom))]">
        <Button type="button" variant="outline" className="px-2 text-(length:--text-label)" disabled={!draft.length} onClick={() => setDraft([])}>Clear selection</Button>
        <SheetClose asChild>
          <Button type="button" className="px-2 text-(length:--text-label)" onClick={() => onApply([...outsideGroup, ...draft])}>Apply filters</Button>
        </SheetClose>
      </SheetFooter>
    </>
  );
}

function TicketSort({ value, onChange, touch }: {
  value: TicketCriteria["sort"];
  onChange: (value: TicketCriteria["sort"]) => void;
  touch?: boolean;
}) {
  return (
    <Select value={value} onValueChange={(id) => {
      const option = ticketSortOptions.find((sort) => sort.id === id);
      if (option) onChange(option.id);
    }}>
      <SelectTrigger aria-label="Sort by" className={touch
        ? cn(touchControl, "w-full border-0 bg-transparent [&>svg:last-child]:hidden data-[size=default]:h-touch", value !== "recommended" && "bg-secondary text-secondary-foreground")
        : "w-auto gap-2 px-3 text-label data-[size=default]:h-touch"}>
        {touch ? <><ArrowDownUp className="size-3.5" aria-hidden /><span>Sort</span></> : <span className="text-muted-foreground">Sort by</span>}
        <span className={touch ? "sr-only" : "font-medium"}><SelectValue /></span>
      </SelectTrigger>
      <SelectContent position="popper" align="end">
        {ticketSortOptions.map(({ id, label }) => <SelectItem key={id} value={id} className="min-h-touch">{label}</SelectItem>)}
      </SelectContent>
    </Select>
  );
}

interface TicketResultsControlsProps {
  path: string;
  criteria: TicketCriteria;
  destinations: readonly DestinationOption[];
  categoryGroup: FilterGroup;
  entryGroup: FilterGroup;
  count: number;
  searchLabel: string;
  keywordLabel: string;
  placeholder: string;
  dateLabel?: string;
  pilot: boolean;
  children: ReactNode;
}

export function TicketResultsControls({
  path, criteria: committedCriteria, destinations, categoryGroup, entryGroup, count, searchLabel, keywordLabel, placeholder, dateLabel,
  pilot, children,
}: TicketResultsControlsProps) {
  const router = useRouter();
  const [pending, startTransition] = useTransition();
  const [criteria, setOptimisticCriteria] = useOptimistic(committedCriteria, (_, next: TicketCriteria) => next);
  const [editing, setEditing] = useState(false);
  const destinationName = useId();
  const countRef = useRef<HTMLParagraphElement>(null);
  const groups = [categoryGroup, entryGroup];
  const places: readonly Omit<DestinationOption, "region">[] = [{ id: "", label: "All destinations" }, ...destinations];
  const destinationLabel = places.find(({ id }) => id === criteria.destination)?.label;
  const searchSummary = [
    criteria.q,
    destinationLabel,
    criteria.date && visitDate.format(new Date(`${criteria.date}T00:00:00Z`)),
    (!pilot || criteria.quantity > 1) && `${criteria.quantity} ${criteria.quantity === 1 ? "ticket" : "tickets"}`,
  ].filter(Boolean).join(" · ");
  const categoryCount = categoryGroup.options.filter(({ id }) => criteria.filters.includes(id)).length;
  const applied = groups.flatMap(({ options }) => options).filter(({ id }) => criteria.filters.includes(id));
  const hasFilters = Boolean(criteria.destination || applied.length);

  function update(next: TicketCriteria, restoreFocus = false) {
    if (restoreFocus) countRef.current?.focus({ preventScroll: true });
    startTransition(() => {
      setOptimisticCriteria(next);
      router.push(ticketSearchHref(path, next), { scroll: false });
    });
  }

  function changeSort(value: string) {
    const sort = ticketSortOptions.find(({ id }) => id === value);
    if (sort) update({ ...criteria, sort: sort.id });
  }

  const activeFilters = hasFilters && (
    <div className="space-y-1">
      <div role="group" aria-label="Applied filters" className="flex flex-wrap gap-1.5">
        {criteria.destination && destinationLabel && (
          <FilterChip label={destinationLabel} removable onClick={() => update({ ...criteria, destination: "" }, true)} />
        )}
        {applied.map(({ id, label }) => (
          <FilterChip key={id} label={label} removable
            onClick={() => update({ ...criteria, filters: criteria.filters.filter((filter) => filter !== id) }, true)} />
        ))}
      </div>
      <Button type="button" variant="link" size="sm" className="h-touch px-0"
        onClick={() => update({ ...criteria, destination: "", filters: [] }, true)}>Clear all filters</Button>
    </div>
  );

  return (
    <div className={cn("grid items-start gap-4 lg:gap-[1.3125rem]",
      pilot ? "lg:grid-cols-[17.125rem_minmax(0,1fr)]" : "lg:grid-cols-[13rem_minmax(0,1fr)]")}>
      <aside aria-label="Filters" className="hidden min-w-0 space-y-4 rounded-xl border bg-card p-4 lg:block">
        <div className="space-y-2">
          <h3 className="text-base font-semibold">Filters</h3>
          {activeFilters}
        </div>
        <fieldset className="min-w-0 border-t pt-1">
          <legend className="pr-2 text-label font-semibold">Destination</legend>
          {places.map(({ id, label, disabled }) => (
            <label key={id} className={cn("flex min-h-touch items-center gap-3 rounded-md px-1 text-label hover:bg-accent", !pilot && "min-h-8")}>
              <input type="radio" name={destinationName} value={id} checked={criteria.destination === id} disabled={disabled}
                className="focus-ring size-4 shrink-0 accent-primary" onChange={() => update({ ...criteria, destination: id })} />
              {label}
            </label>
          ))}
        </fieldset>
        <FilterOptions groups={groups} compact={!pilot} selected={criteria.filters} onChange={(filters) => update({ ...criteria, filters })} />
      </aside>

      <div className={cn("min-w-0 space-y-3", pilot ? "lg:space-y-4" : "lg:space-y-3")}>
        <div data-slot="attraction-results-toolbar"
          className={cn("flex flex-col gap-2 lg:grid lg:grid-cols-[minmax(0,1fr)_auto] lg:gap-x-4 lg:rounded-xl lg:bg-card",
            "lg:gap-y-1.5 lg:px-3 lg:py-2.5")}>
          <div className="order-3 flex flex-wrap items-baseline gap-x-3 gap-y-0.5 lg:order-first lg:col-span-2">
            <p ref={countRef} role="status" tabIndex={-1} className="w-fit rounded-sm text-label font-semibold">
              {pending ? "Updating results…" : `${count} ${count === 1 ? "example" : "examples"}`}
            </p>
            <p className="text-meta text-muted-foreground">Catalogue preview · Sample entry terms</p>
            {criteria.sort !== "recommended" && <p className="text-meta font-medium lg:hidden">Lowest ticket price first</p>}
          </div>

          <Dialog open={editing} onOpenChange={setEditing}>
            <DialogTrigger asChild>
              <Button data-slot="attraction-query" type="button" variant="outline"
                className={cn("h-touch min-w-0 justify-start px-3 text-(length:--text-label)", "border-transparent bg-muted hover:bg-accent")}>
                <Search aria-hidden className="text-muted-foreground" />
                <span className="min-w-0 flex-1 truncate text-left font-medium">
                  {searchSummary || "All destinations"}
                </span>
                <span className="text-link">Edit search</span>
              </Button>
            </DialogTrigger>
            <DialogContent className="max-w-xl overscroll-contain">
              <DialogHeader>
                <DialogTitle>Edit search</DialogTitle>
                <DialogDescription>{dateLabel ? "Visit dates are planning preferences."
                  : "Search by keyword or destination and set your example ticket quantity."}</DialogDescription>
              </DialogHeader>
              <TicketSearchForm path={path} label={searchLabel} keywordLabel={keywordLabel}
                placeholder={placeholder} dateLabel={dateLabel} destinations={destinations} initial={criteria}
                className="max-w-none rounded-none border-0 p-0 sm:px-0 sm:py-0"
                onSearch={(next) => { setEditing(false); update(next); }} />
            </DialogContent>
          </Dialog>

          <div className="hidden lg:block">
            {pilot ? <TicketSort value={criteria.sort} onChange={(sort) => update({ ...criteria, sort })} />
              : <ResultsSortMenu options={ticketSortOptions} value={criteria.sort} onChange={changeSort} />}
          </div>

          <div data-slot="attraction-touch-controls" role="group" aria-label="Listing controls"
            className="order-2 grid bg-card grid-cols-4 divide-x rounded-lg border max-sm:-mx-5 max-sm:rounded-none max-sm:border-x-0 lg:hidden">
            <TicketFilterSheet title="Destinations" description="Choose where to browse ticket examples."
              trigger={<Button type="button" variant="ghost" className={cn(touchControl, criteria.destination && "bg-secondary text-secondary-foreground")}>
                <MapPin className="size-3.5" aria-hidden /><span>Destination</span>
              </Button>}>
              <ul className="min-h-0 overflow-y-auto overscroll-contain p-3 pb-[max(0.75rem,env(safe-area-inset-bottom))]">
                {places.map(({ id, label, disabled }) => (
                  <li key={id}>
                    <SheetClose asChild>
                      <Button type="button" variant={id === criteria.destination ? "secondary" : "ghost"}
                        aria-pressed={id === criteria.destination} disabled={disabled}
                        className="h-touch w-full justify-start text-(length:--text-label)" onClick={() => update({ ...criteria, destination: id })}>{label}</Button>
                    </SheetClose>
                  </li>
                ))}
              </ul>
            </TicketFilterSheet>
            <TicketFilterSheet title="Categories" description={dateLabel ? "Choose attraction types to browse." : `Filter by ${categoryGroup.label.toLowerCase()}.`}
              trigger={<Button type="button" variant="ghost" className={cn(touchControl, categoryCount > 0 && "bg-secondary text-secondary-foreground")}>
                <List className="size-3.5" aria-hidden /><span>Categories</span>
              </Button>}>
              <TicketFilterDraft groups={[categoryGroup]} selected={criteria.filters} onApply={(filters) => update({ ...criteria, filters })} />
            </TicketFilterSheet>
            <TicketFilterSheet title="Filters" description={dateLabel ? "Narrow the examples by attraction type or entry validity."
                : `Filter by ${categoryGroup.label.toLowerCase()} or ${entryGroup.label.toLowerCase()}.`}
              trigger={<Button type="button" variant="ghost" className={cn(touchControl, applied.length > 0 && "bg-secondary text-secondary-foreground")}>
                <SlidersHorizontal className="size-3.5" aria-hidden /><span>Filters{!pilot && applied.length > 0 ? ` (${applied.length})` : ""}</span>
              </Button>}>
              <TicketFilterDraft groups={groups} selected={criteria.filters} onApply={(filters) => update({ ...criteria, filters })} />
            </TicketFilterSheet>
            {pilot ? <TicketSort touch value={criteria.sort} onChange={(sort) => update({ ...criteria, sort })} />
              : <ResultsSortMenu options={ticketSortOptions} value={criteria.sort} onChange={changeSort}
                display="Sort" className={cn(touchControl, "w-full border-0", criteria.sort !== "recommended" && "bg-secondary text-secondary-foreground")} /> }
          </div>
          {hasFilters && <div className="order-4 lg:hidden">{activeFilters}</div>}
        </div>
        <div aria-busy={pending}>{children}</div>
      </div>
    </div>
  );
}
