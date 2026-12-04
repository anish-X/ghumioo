"use client";

import { useOptimistic, useTransition, type ReactNode } from "react";
import { useRouter } from "next/navigation";
import { FilterChip, FilterSidebar, type FilterGroup } from "@/components/search/filters";
import { SortDropdown } from "@/components/search/search-fields";
import { transportHref, transportSearchPath, transportSortOptions, type TransportCriteria } from "./search";

export function TransportResultsControls({ criteria, groups, count, children, path = transportSearchPath, serviceLabel = "ride" }: {
  criteria: TransportCriteria; groups: readonly FilterGroup[]; count: number; children: ReactNode; path?: string; serviceLabel?: string;
}) {
  const router = useRouter();
  const [pending, startTransition] = useTransition();
  const [current, updateOptimistic] = useOptimistic(criteria, (_, next: TransportCriteria) => next);
  function update(next: TransportCriteria) {
    startTransition(() => {
      updateOptimistic(next);
      router.push(transportHref(path, next), { scroll: false });
    });
  }
  return (
    <div className="grid grid-cols-[auto_minmax(0,1fr)] items-end gap-3 lg:grid-cols-[var(--container-filter-rail)_minmax(0,1fr)] lg:items-start lg:gap-6" aria-busy={pending}>
      <FilterSidebar groups={groups} selected={current.filters} onChange={(filters) => update({ ...current, filters })} stickyMobileActions />
      <div className="contents lg:block lg:min-w-0 lg:space-y-4">
        <div className="flex min-w-0 flex-wrap items-end justify-end gap-2 lg:justify-between">
          <p role="status" className="hidden pb-2 text-label text-muted-foreground lg:block">
            {pending ? "Updating results…" : `${count} example ${count === 1 ? serviceLabel : `${serviceLabel}s`}`}
          </p>
          <SortDropdown options={transportSortOptions} value={current.sort} onChange={(value) => {
            const sort = transportSortOptions.find(({ id }) => id === value);
            if (sort) update({ ...current, sort: sort.id });
          }} />
        </div>
        <div className="col-span-2 min-w-0 space-y-3">
          <p role="status" className="text-label text-muted-foreground lg:hidden">
            {pending ? "Updating results…" : `${count} example ${count === 1 ? serviceLabel : `${serviceLabel}s`}`}
          </p>
          {current.filters.length > 0 && (
            <div role="group" aria-label="Applied filters" className="flex flex-wrap gap-2">
              {groups.flatMap(({ options }) => [...options]).filter(({ id }) => current.filters.includes(id)).map(({ id, label }) => (
                <FilterChip key={id} label={label} removable
                  onClick={() => update({ ...current, filters: current.filters.filter((option) => option !== id) })} />
              ))}
              <button type="button" onClick={() => update({ ...current, filters: [], sort: "recommended" })}
                className="focus-ring min-h-touch rounded-md px-2 text-label font-semibold text-link hover:underline">Clear all</button>
            </div>
          )}
          {children}
        </div>
      </div>
    </div>
  );
}
