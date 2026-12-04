"use client";

import { useOptimistic, useTransition, type ReactNode } from "react";
import { useRouter } from "next/navigation";

import { ResultsControls } from "@/components/search/results-controls";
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
    <ResultsControls groups={stayFilterGroups} selected={current.filters}
      onFilters={(filters) => update({ ...current, filters })} sortOptions={staySortOptions} sort={current.sort}
      onSort={(value) => {
        const sort = staySortOptions.find((option) => option.id === value);
        if (sort) update({ ...current, sort: sort.id });
      }} status={`${count} ${count === 1 ? "example stay" : "example stays"}`} pending={pending}>
      {children}
    </ResultsControls>
  );
}
