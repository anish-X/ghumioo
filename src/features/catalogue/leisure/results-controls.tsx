"use client";

import { useOptimistic, useTransition, type ReactNode } from "react";
import { useRouter } from "next/navigation";
import type { FilterGroup } from "@/components/search/filters";
import { ResultsControls } from "@/components/search/results-controls";
import { leisureHref, leisureSortOptions, type LeisureCriteria } from "./search";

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
    <ResultsControls groups={groups} selected={current.filters}
      onFilters={(filters) => update({ ...current, filters })} sortOptions={leisureSortOptions} sort={current.sort}
      onSort={(value) => {
        const sort = leisureSortOptions.find((option) => option.id === value);
        if (sort) update({ ...current, sort: sort.id });
      }} status={`${count} ${count === 1 ? "example" : "examples"}`} pending={pending}>
      {children}
    </ResultsControls>
  );
}
