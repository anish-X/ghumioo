"use client";

import { useOptimistic, useTransition, type ReactNode } from "react";
import { useRouter } from "next/navigation";
import type { FilterGroup } from "@/components/search/filters";
import { ResultsControls } from "@/components/search/results-controls";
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
    <ResultsControls groups={groups} selected={current.filters}
      shortcuts={groups.find(({ id }) => id === "vehicle" || id === "class")}
      onFilters={(filters) => update({ ...current, filters })} sortOptions={transportSortOptions} sort={current.sort}
      onSort={(value) => {
        const sort = transportSortOptions.find((option) => option.id === value);
        if (sort) update({ ...current, sort: sort.id });
      }} status={`${count} ${count === 1 ? `example ${serviceLabel}` : `example ${serviceLabel}s`}`} pending={pending}>
      {children}
    </ResultsControls>
  );
}
