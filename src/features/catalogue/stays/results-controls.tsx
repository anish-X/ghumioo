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

  function update(next: StayCriteria) {
    startTransition(() => {
      updateOptimistic(next);
      router.push(staySearchHref(path, next), { scroll: false });
    });
  }

  return (
    <div className="grid items-start gap-4 lg:grid-cols-[var(--container-filter-rail)_minmax(0,1fr)] lg:gap-6">
      <FilterSidebar groups={stayFilterGroups} selected={current.filters}
        onChange={(filters) => update({ ...current, filters })} />
      <div className="min-w-0 space-y-4" aria-busy={pending}>
        <div className="flex flex-wrap items-end justify-between gap-3">
          <p role="status" className="pb-2 text-label text-muted-foreground">
            {pending ? "Updating results…" : `${count} example ${count === 1 ? "stay" : "stays"}`}
          </p>
          <SortDropdown options={staySortOptions} value={current.sort} onChange={(value) => {
            const sort = staySortOptions.find(({ id }) => id === value);
            if (sort) update({ ...current, sort: sort.id });
          }} />
        </div>
        {current.filters.length > 0 && (
          <div role="group" aria-label="Applied filters" className="flex flex-wrap gap-2">
            {stayFilterGroups.flatMap(({ options }) => [...options]).filter(({ id }) => current.filters.includes(id)).map(({ id, label }) => (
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
