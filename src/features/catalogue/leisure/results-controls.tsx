"use client";

import { useOptimistic, useTransition, type ReactNode } from "react";
import { useRouter } from "next/navigation";
import { FilterChip, FilterSidebar, type FilterGroup } from "@/components/search/filters";
import { Button } from "@/components/ui/button";
import { SortDropdown } from "@/components/search/search-fields";
import { defaultLeisureCriteria, leisureHref, leisureSortOptions, type LeisureCriteria } from "./search";

export function LeisureResultsControls({
  criteria, path, groups, count, children,
}: { criteria: LeisureCriteria; path: string; groups: readonly FilterGroup[]; count: number; children: ReactNode }) {
  const router = useRouter();
  const [pending, startTransition] = useTransition();
  const [current, updateOptimistic] = useOptimistic(criteria, (_, next: LeisureCriteria) => next);

  function update(next: LeisureCriteria) {
    startTransition(() => {
      updateOptimistic(next);
      router.push(leisureHref(path, next), { scroll: false });
    });
  }

  return (
    <div className="grid grid-cols-[auto_minmax(0,1fr)] items-end gap-x-3 gap-y-3 lg:items-start lg:grid-cols-[var(--container-filter-rail)_minmax(0,1fr)] lg:gap-6">
      <FilterSidebar groups={groups} stickyMobileActions selected={current.filters} onChange={(filters) => update({ ...current, filters })} />
      <div className="min-w-0 max-lg:contents lg:space-y-4" aria-busy={pending}>
        <div className="flex min-w-0 flex-wrap items-end justify-end gap-x-3 gap-y-1 lg:justify-between">
          <p role="status" className="pb-2 text-label text-muted-foreground">
            {pending ? "Updating results…" : `${count} ${count === 1 ? "example" : "examples"}`}
          </p>
          <SortDropdown options={leisureSortOptions} value={current.sort} onChange={(value) => {
            const sort = leisureSortOptions.find(({ id }) => id === value);
            if (sort) update({ ...current, sort: sort.id });
          }} />
        </div>
        {(current.q || current.destination || current.date || current.period || current.adults !== 1 ||
          current.children > 0 || current.filters.length > 0 || current.sort !== "recommended") && (
          <div role="group" aria-label="Applied filters" className="col-span-full flex flex-wrap items-center gap-2">
            {groups.flatMap(({ options }) => options).filter(({ id }) => current.filters.includes(id)).map(({ id, label }) => (
              <FilterChip key={id} label={label} removable
                onClick={() => update({ ...current, filters: current.filters.filter((filter) => filter !== id) })} />
            ))}
            <Button type="button" variant="link" className="h-touch px-0" onClick={() => update(defaultLeisureCriteria)}>Clear all</Button>
          </div>
        )}
        <div className="col-span-full min-w-0">{children}</div>
      </div>
    </div>
  );
}
