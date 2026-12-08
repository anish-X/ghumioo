"use client";

import { useId, useState, type ReactNode } from "react";
import { ChevronDown, SlidersHorizontal } from "lucide-react";

export function QueueFilters({ children, filtered }: { children: ReactNode; filtered: boolean }) {
  const [open, setOpen] = useState(false);
  const id = useId();
  return <div className="min-w-0">
    <button type="button" aria-expanded={open} aria-controls={id} onClick={() => setOpen(!open)}
      className="focus-ring flex min-h-11 w-full items-center gap-2 rounded-lg border bg-card px-3 text-left text-label font-semibold sm:hidden">
      <SlidersHorizontal aria-hidden className="size-4 shrink-0 text-link" />
      <span className="min-w-0 flex-1">Filters{filtered ? " applied" : ""}</span>
      <ChevronDown aria-hidden className={`size-4 shrink-0 ${open ? "rotate-180" : ""}`} />
    </button>
    <div id={id} className={open ? "mt-2 sm:mt-0" : "hidden sm:block"}>{children}</div>
  </div>;
}
