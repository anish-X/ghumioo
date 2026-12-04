"use client";

import { useOptimistic, useTransition, type ReactNode } from "react";
import { useRouter } from "next/navigation";
import { FilterChip, FilterSidebar, type FilterGroup } from "@/components/search/filters";
import { SortDropdown } from "@/components/search/search-fields";
import { experienceSearchHref, experienceSortOptions, type ExperienceCriteria } from "./search";

interface ExperienceResultsControlsProps {
  groups: readonly FilterGroup[];
  criteria: ExperienceCriteria;
  searchRoute: string;
  count: number;
  children: ReactNode;
}

export function ExperienceResultsControls({
  groups, criteria, searchRoute, count, children,
}: ExperienceResultsControlsProps) {
  const router = useRouter();
  const [pending, startTransition] = useTransition();
  const [current, updateOptimistic] = useOptimistic(criteria, (_, next: ExperienceCriteria) => next);

  function update(next: ExperienceCriteria) {
    startTransition(() => {
      updateOptimistic(next);
      router.push(experienceSearchHref(searchRoute, next), { scroll: false });
    });
  }

  return (
    <div className="grid grid-cols-[auto_minmax(0,1fr)] items-start gap-x-3 gap-y-4 lg:grid-cols-[var(--container-filter-rail)_minmax(0,1fr)] lg:gap-6">
      <FilterSidebar stickyMobileActions groups={groups} selected={current.filters} onChange={(filters) => update({ ...current, filters })} />
      <div className="min-w-0 max-lg:contents lg:space-y-4" aria-busy={pending}>
        <div className="flex flex-wrap items-center justify-end gap-x-3 gap-y-1 lg:justify-between">
          <p role="status" className="text-label text-muted-foreground">
            {pending ? "Updating results…" : `${count} ${count === 1 ? "example" : "examples"}`}
          </p>
          <SortDropdown options={experienceSortOptions} value={current.sort} onChange={(value) => {
            const sort = experienceSortOptions.find(({ id }) => id === value);
            if (sort) update({ ...current, sort: sort.id });
          }} />
        </div>
        {current.filters.length > 0 && (
          <div aria-label="Applied filters" role="group" className="col-span-full flex flex-wrap gap-2">
            {groups.flatMap(({ options }) => options.filter(({ id }) => current.filters.includes(id))).map(({ id, label }) => (
              <FilterChip key={id} label={label} removable onClick={() => update({
                ...current, filters: current.filters.filter((selected) => selected !== id),
              })} />
            ))}
          </div>
        )}
        <div className="col-span-full min-w-0">{children}</div>
      </div>
    </div>
  );
}
