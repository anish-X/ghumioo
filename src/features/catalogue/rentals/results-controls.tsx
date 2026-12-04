"use client";

import { useOptimistic, useTransition, type ReactNode } from "react";
import { useRouter } from "next/navigation";
import { FilterChip, FilterSidebar, type FilterGroup } from "@/components/search/filters";
import { SortDropdown } from "@/components/search/search-fields";
import { rentalHref, rentalSortOptions, type RentalCriteria } from "./search";

export function RentalResultsControls({ path, groups, criteria, count, children }: {
  path: string; groups: readonly FilterGroup[]; criteria: RentalCriteria; count: number; children: ReactNode;
}) {
  const router = useRouter();
  const [pending, startTransition] = useTransition();
  const [current, updateOptimistic] = useOptimistic(criteria, (_, next: RentalCriteria) => next);
  function update(next: RentalCriteria) {
    startTransition(() => {
      updateOptimistic(next);
      router.push(rentalHref(path, next), { scroll: false });
    });
  }
  const sortProps = { options: rentalSortOptions, value: current.sort, onChange: (value: string) => {
    const sort = rentalSortOptions.find(({ id }) => id === value)?.id;
    if (sort) update({ ...current, sort });
  } };
  return (
    <div className="grid grid-cols-[auto_minmax(0,1fr)] items-end gap-3 lg:grid-cols-[var(--container-filter-rail)_minmax(0,1fr)] lg:items-start lg:gap-6" aria-busy={pending}>
      <FilterSidebar groups={groups} selected={current.filters} onChange={(filters) => update({ ...current, filters })} stickyMobileActions />
      <div className="contents lg:block lg:min-w-0 lg:space-y-4">
        <div className="flex min-w-0 flex-wrap items-end justify-end gap-2 lg:justify-between">
          <p role="status" className="hidden pb-2 text-label text-muted-foreground lg:block">
            {pending ? "Updating rentals…" : `${count} example ${count === 1 ? "vehicle" : "vehicles"}`}
          </p>
          <SortDropdown {...sortProps} />
        </div>
        <div className="col-span-2 min-w-0 space-y-3">
          <p role="status" className="text-label text-muted-foreground lg:hidden">
            {pending ? "Updating rentals…" : `${count} example ${count === 1 ? "vehicle" : "vehicles"}`}
          </p>
          {(current.filters.length > 0 || current.sort !== "recommended") && (
            <div role="group" aria-label="Applied rental filters" className="flex flex-wrap gap-2">
              {groups.flatMap(({ options }) => [...options]).filter(({ id }) => current.filters.includes(id)).map(({ id, label }) => (
                <FilterChip key={id} label={label} removable
                  onClick={() => update({ ...current, filters: current.filters.filter((filter) => filter !== id) })} />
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
