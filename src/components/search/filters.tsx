"use client";

import { useState } from "react";
import { SlidersHorizontal, X } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Sheet, SheetClose, SheetContent, SheetDescription, SheetFooter, SheetHeader, SheetTitle, SheetTrigger } from "@/components/ui/sheet";
import { cn } from "@/lib/utils";
import type { SearchOption } from "./search-fields";

interface FilterChipProps {
  label: string;
  onClick: () => void;
  selected?: boolean;
  removable?: boolean;
}

export function FilterChip({ label, selected = false, removable = false, onClick }: FilterChipProps) {
  return (
    <button type="button" onClick={onClick} aria-pressed={removable ? undefined : selected}
      aria-label={removable ? `Remove ${label} filter` : undefined}
      className={cn(
        "control-transition focus-ring inline-flex min-h-touch items-center gap-2 rounded-pill border px-4 text-label font-semibold hover:bg-accent",
        selected || removable ? "border-primary bg-secondary text-secondary-foreground" : "border-input bg-background text-foreground",
      )}>
      {label} {removable && <X className="size-4" aria-hidden />}
    </button>
  );
}

export interface FilterGroup {
  id: string;
  label: string;
  options: readonly SearchOption[];
}

interface FilterSidebarProps {
  groups: readonly FilterGroup[];
  selected: readonly string[];
  onChange: (next: string[]) => void;
  resultCount?: number;
  stickyMobileActions?: boolean;
}

export function FilterOptions({ groups, selected, onChange }: FilterSidebarProps) {
  return (
    <div className="space-y-4">
      {groups.map(({ id, label, options }) => (
        <fieldset key={id} className="min-w-0 border-t pt-2">
          <legend className="pr-2 text-label font-semibold">{label}</legend>
          {options.map(({ id: optionId, label: optionLabel, disabled }) => {
            const checked = selected.includes(optionId);
            return (
              <label key={optionId} className="flex min-h-touch items-center gap-3 rounded-md px-1 text-label hover:bg-accent has-disabled:cursor-not-allowed has-disabled:text-disabled-foreground">
                <input type="checkbox" name={id} value={optionId} className="size-4 shrink-0 accent-primary"
                  checked={checked} disabled={disabled}
                  onChange={() => onChange(checked ? selected.filter((id) => id !== optionId) : [...selected, optionId])} />
                {optionLabel}
              </label>
            );
          })}
        </fieldset>
      ))}
    </div>
  );
}

function MobileFilters({ groups, selected, onChange, stickyMobileActions }: FilterSidebarProps) {
  const [draft, setDraft] = useState([...selected]);
  const resultCount = draft.length === 1 ? "1 selected" : `${draft.length} selected`;

  return (
    <>
      <SheetHeader className={stickyMobileActions ? "shrink-0" : undefined}>
        <SheetTitle>Filters</SheetTitle>
        <SheetDescription aria-live="polite">{resultCount}</SheetDescription>
      </SheetHeader>
      <div className={cn("px-5 sm:px-6", stickyMobileActions && "min-h-0 flex-1 overflow-y-auto overscroll-contain")}>
        <FilterOptions groups={groups} selected={draft} onChange={setDraft} />
      </div>
      <SheetFooter className={stickyMobileActions ? "grid shrink-0 grid-cols-2" : undefined}>
        <Button type="button" variant="outline" onClick={() => setDraft([])} disabled={!draft.length}>Clear filters</Button>
        <SheetClose asChild>
          <Button type="button" onClick={() => onChange(draft)}>Apply filters</Button>
        </SheetClose>
      </SheetFooter>
    </>
  );
}

export function FilterSidebar(props: FilterSidebarProps) {
  const { selected, onChange, resultCount } = props;

  return (
    <>
      <aside aria-label="Filters" className="hidden w-full max-w-filter-rail space-y-4 rounded-xl border bg-card p-4 lg:block">
        <div className="flex flex-wrap items-center justify-between gap-x-2">
          <h3 className="text-card-title font-title">Filters</h3>
          <Button type="button" size="sm" variant="link" className="px-0" onClick={() => onChange([])} disabled={!selected.length}>
            Clear filters
          </Button>
        </div>
        {resultCount !== undefined && <p role="status" className="text-meta text-muted-foreground">{resultCount} {resultCount === 1 ? "result" : "results"}</p>}
        <FilterOptions {...props} />
      </aside>
      <div className="lg:hidden">
        <Sheet>
          <SheetTrigger asChild>
            <Button type="button" variant="outline">
              <SlidersHorizontal aria-hidden /> Filters{selected.length ? ` (${selected.length})` : ""}
            </Button>
          </SheetTrigger>
          <SheetContent side="bottom" className={cn("max-h-[85dvh]", props.stickyMobileActions && "overflow-hidden")}>
            <MobileFilters {...props} key={JSON.stringify(selected)} />
          </SheetContent>
        </Sheet>
      </div>
    </>
  );
}
