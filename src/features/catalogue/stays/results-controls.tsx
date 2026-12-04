"use client";

import { useOptimistic, useTransition, type ReactNode } from "react";
import { useRouter } from "next/navigation";
import { FilterChip, FilterSidebar } from "@/components/search/filters";
import { SortDropdown } from "@/components/search/search-fields";
import { stayFilterGroups, staySearchHref, staySortOptions, type StayCriteria } from "./search";

export function StayResultsControls({
  criteria, path, count, children,
}: { criteria: StayCriteria; path: string; count: number; children: ReactNode }) {
  const router = useRouter();
  const [pending, startTransition] = useTransition();
  const [current, updateOptimistic] = useOptimistic(criteria, (_, next: StayCriteria) => next);
  const status = pending ? "Updating results…" : `${count} example ${count === 1 ? "stay" : "stays"}`;

  function update(next: StayCriteria) {
    startTransition(() => {
      updateOptimistic(next);
      router.push(staySearchHref(path, next), { scroll: false });
    });
  }

  return (
    <div className="grid grid-cols-[auto_minmax(0,1fr)] items-end gap-3 lg:grid-cols-[var(--container-filter-rail)_minmax(0,1fr)] lg:items-start lg:gap-6" aria-busy={pending}>
      <FilterSidebar groups={stayFilterGroups} selected={current.filters}
        onChange={(filters) => update({ ...current, filters })} stickyMobileActions />
      <div className="contents lg:block lg:min-w-0 lg:space-y-4">
        <div className="flex min-w-0 flex-wrap items-end justify-end gap-3 lg:justify-between">
          <p role="status" className="hidden pb-2 text-label text-muted-foreground lg:block">{status}</p>
          <SortDropdown options={staySortOptions} value={current.sort} onChange={(value) => {
            const sort = staySortOptions.find(({ id }) => id === value);
            if (sort) update({ ...current, sort: sort.id });
          }} />
        </div>
        <div className="col-span-2 min-w-0 space-y-3">
          <p role="status" className="text-label text-muted-foreground lg:hidden">{status}</p>
          {current.filters.length > 0 && (
            <div role="group" aria-label="Applied filters" className="flex flex-wrap gap-2">
              {stayFilterGroups.flatMap(({ options }) => [...options]).filter(({ id }) => current.filters.includes(id)).map(({ id, label }) => (
                <FilterChip key={id} label={label} removable
                  onClick={() => update({ ...current, filters: current.filters.filter((filter) => filter !== id) })} />
              ))}
              <button type="button" onClick={() => update({ ...current, filters: [] })}
                className="focus-ring min-h-touch rounded-md px-2 text-label font-semibold text-link hover:underline">
                Clear all
              </button>
            </div>
          )}
          {children}
        </div>
      </div>
    </div>
  );
}
