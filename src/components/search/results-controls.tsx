"use client";

import { useRef, type ReactNode } from "react";
import { FilterChip, FilterSidebar, type FilterGroup } from "./filters";
import { ResultsSortMenu } from "./results-sort-menu";
import type { SearchOption } from "./search-fields";

interface ResultsControlsProps {
  groups: readonly FilterGroup[];
  selected: string[];
  onFilters: (filters: string[]) => void;
  sortOptions: readonly SearchOption[];
  sort: string;
  onSort: (sort: string) => void;
  status: string;
  shortcuts?: FilterGroup;
  pending: boolean;
  children: ReactNode;
}

export function ResultsControls({
  groups, selected, onFilters, sortOptions, sort, onSort, status, pending, shortcuts, children,
}: ResultsControlsProps) {
  const count = useRef<HTMLParagraphElement>(null);
  const active = groups.flatMap(({ options }) => options).filter(({ id }) => selected.includes(id));

  function clearOrRemove(filters: string[]) {
    count.current?.focus({ preventScroll: true });
    onFilters(filters);
  }

  return (
    <div className="space-y-3" aria-busy={pending}>
      {shortcuts && (
        <div role="group" aria-label={shortcuts.label} className="flex flex-wrap items-center gap-2">
          {shortcuts.options.map(({ id, label }) => (
            <FilterChip key={id} label={label} selected={selected.includes(id)}
              onClick={() => onFilters(selected.includes(id) ? selected.filter((filter) => filter !== id) : [...selected, id])} />
          ))}
        </div>
      )}
      <div className="grid min-w-0 grid-cols-[auto_minmax(0,1fr)] items-start gap-3 lg:grid-cols-[13rem_minmax(0,1fr)] lg:gap-5">
        <div className="col-span-full row-start-1 flex flex-wrap items-center justify-between gap-2 lg:col-start-2 lg:col-span-1">
          <p ref={count} role="status" tabIndex={-1} className="focus-ring rounded-sm text-label font-semibold">
            {pending ? "Updating results…" : status}
          </p>
          <div className="hidden lg:block">
            <ResultsSortMenu options={sortOptions} value={sort} onChange={onSort} />
          </div>
        </div>
        <FilterSidebar groups={groups} selected={selected} onChange={onFilters} onClear={() => clearOrRemove([])} compact stickyMobileActions
          className="col-start-1 row-start-2" />
        <div className="col-start-2 row-start-2 min-w-0 justify-self-end lg:hidden">
          <ResultsSortMenu options={sortOptions} value={sort} onChange={onSort} />
        </div>
        <div className="col-span-full row-start-3 min-w-0 space-y-3 lg:col-start-2 lg:col-span-1 lg:row-start-2">
          {active.length > 0 && (
            <div role="group" aria-label="Applied filters" className="flex flex-wrap items-center gap-2">
              {active.map(({ id, label }) => (
                <FilterChip key={id} label={label} removable
                  onClick={() => clearOrRemove(selected.filter((filter) => filter !== id))} />
              ))}
              <button type="button" className="focus-ring min-h-touch rounded-md px-2 text-label font-semibold text-link hover:underline"
                onClick={() => clearOrRemove([])}>Clear all filters</button>
            </div>
          )}
          {children}
        </div>
      </div>
    </div>
  );
}
