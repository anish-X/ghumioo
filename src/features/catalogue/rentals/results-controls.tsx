"use client";

import { useOptimistic, useTransition, type ReactNode } from "react";
import { useRouter } from "next/navigation";
import type { FilterGroup } from "@/components/search/filters";
import { ResultsControls } from "@/components/search/results-controls";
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
  return (
    <ResultsControls groups={groups} selected={current.filters}
      shortcuts={groups.find(({ id }) => id === "class")}
      onFilters={(filters) => update({ ...current, filters })} sortOptions={rentalSortOptions} sort={current.sort}
      onSort={(value) => {
        const sort = rentalSortOptions.find((option) => option.id === value);
        if (sort) update({ ...current, sort: sort.id });
      }} status={`${count} ${count === 1 ? "example vehicle" : "example vehicles"}`} pending={pending}>
      {children}
    </ResultsControls>
  );
}
