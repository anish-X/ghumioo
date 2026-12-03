"use client";

import { useOptimistic, useTransition, type ReactNode } from "react";
import { useRouter } from "next/navigation";
import { FilterChip, FilterSidebar, type FilterGroup } from "@/components/search/filters";
import { SortDropdown } from "@/components/search/search-fields";
import { ticketSearchHref, ticketSortOptions, type TicketCriteria } from "./search";

export function TicketResultsControls({
  criteria, path, groups, count, children,
}: { criteria: TicketCriteria; path: string; groups: readonly FilterGroup[]; count: number; children: ReactNode }) {
  const router = useRouter();
  const [pending, startTransition] = useTransition();
  const [current, updateOptimistic] = useOptimistic(criteria, (_, next: TicketCriteria) => next);

  function update(next: TicketCriteria) {
    startTransition(() => {
      updateOptimistic(next);
      router.push(ticketSearchHref(path, next), { scroll: false });
    });
  }

  return (
    <div className="grid items-start gap-4 lg:grid-cols-[var(--container-filter-rail)_minmax(0,1fr)] lg:gap-6">
      <FilterSidebar groups={groups} selected={current.filters} onChange={(filters) => update({ ...current, filters })} />
      <div className="min-w-0 space-y-4" aria-busy={pending}>
        <div className="flex flex-wrap items-end justify-between gap-3">
          <p role="status" className="pb-2 text-label text-muted-foreground">
            {pending ? "Updating results…" : `${count} ${count === 1 ? "example" : "examples"}`}
          </p>
          <SortDropdown options={ticketSortOptions} value={current.sort} onChange={(value) => {
            const sort = ticketSortOptions.find(({ id }) => id === value);
            if (sort) update({ ...current, sort: sort.id });
          }} />
        </div>
        {current.filters.length > 0 && (
          <div role="group" aria-label="Applied filters" className="flex flex-wrap gap-2">
            {groups.flatMap(({ options }) => options).filter(({ id }) => current.filters.includes(id)).map(({ id, label }) => (
              <FilterChip key={id} label={label} removable
                onClick={() => update({ ...current, filters: current.filters.filter((filter) => filter !== id) })} />
            ))}
          </div>
        )}
        {children}
      </div>
    </div>
  );
}
