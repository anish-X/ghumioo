"use client";

import { useOptimistic, useTransition, type ReactNode } from "react";
import { useRouter } from "next/navigation";
import type { FilterGroup } from "@/components/search/filters";
import { ResultsControls } from "@/components/search/results-controls";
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
    <ResultsControls groups={groups} selected={current.filters}
      onFilters={(filters) => update({ ...current, filters })} sortOptions={experienceSortOptions} sort={current.sort}
      onSort={(value) => {
        const sort = experienceSortOptions.find((option) => option.id === value);
        if (sort) update({ ...current, sort: sort.id });
      }} status={`${count} ${count === 1 ? "example" : "examples"}`} pending={pending}>
      {children}
    </ResultsControls>
  );
}
