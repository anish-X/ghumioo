"use client";

import { ArrowDownUp, ChevronDown } from "lucide-react";
import { Button } from "@/components/ui/button";
import {
  DropdownMenu, DropdownMenuContent, DropdownMenuRadioGroup, DropdownMenuRadioItem, DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";
import { cn } from "@/lib/utils";
import type { SearchOption } from "./search-fields";

export function ResultsSortMenu({ options, value, onChange, display, className }: {
  options: readonly SearchOption[];
  value: string;
  onChange: (value: string) => void;
  display?: string;
  className?: string;
}) {
  const selectedLabel = options.find(({ id }) => id === value)?.label;

  return (
    <DropdownMenu modal={false}>
      <DropdownMenuTrigger asChild>
        <Button type="button" variant="outline" aria-label={selectedLabel ? `Sort by ${selectedLabel}` : "Sort by"}
          className={cn("h-touch max-w-full gap-2 px-3 text-label font-medium", className)}>
          {display ? <><ArrowDownUp aria-hidden />{display}</> : <>
            <span className="min-w-0 truncate">{selectedLabel ?? "Sort"}</span>
            <ChevronDown className="text-muted-foreground" aria-hidden />
          </>}
        </Button>
      </DropdownMenuTrigger>
      <DropdownMenuContent align="end" aria-label="Sort by">
        <DropdownMenuRadioGroup value={value} onValueChange={onChange}>
          {options.map(({ id, label, disabled }) => (
            <DropdownMenuRadioItem key={id} value={id} disabled={disabled} className="min-h-touch">
              {label}
            </DropdownMenuRadioItem>
          ))}
        </DropdownMenuRadioGroup>
      </DropdownMenuContent>
    </DropdownMenu>
  );
}
