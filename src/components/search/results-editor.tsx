"use client";

import { useRef, useState, type ReactNode } from "react";
import { Search } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Sheet, SheetContent, SheetDescription, SheetHeader, SheetTitle, SheetTrigger } from "@/components/ui/sheet";

export function ResultsEditor({ summary, preferences, title, description, children }: {
  summary: ReactNode;
  preferences?: ReactNode;
  title: string;
  description: string;
  children: (close: () => void) => ReactNode;
}) {
  const [open, setOpen] = useState(false);
  const heading = useRef<HTMLHeadingElement>(null);

  return (
    <Sheet open={open} onOpenChange={setOpen}>
      <div data-slot="results-search" className="flex max-w-3xl min-w-0 items-center gap-2 rounded-lg border bg-card px-2 py-1 sm:gap-3 sm:pl-3">
        <Search className="hidden size-4 shrink-0 text-muted-foreground sm:block" aria-hidden />
        <div className="min-w-0 flex-1 wrap-anywhere">
          <p className="text-label font-semibold">{summary}</p>
          {preferences && <p className="text-meta text-muted-foreground">{preferences}</p>}
        </div>
        <SheetTrigger asChild>
          <Button type="button" variant="outline" size="sm" className="h-touch shrink-0 px-2.5">Edit search</Button>
        </SheetTrigger>
      </div>
      <SheetContent side="bottom" className="mx-auto max-h-[90dvh] max-w-4xl overflow-y-auto overscroll-contain sm:rounded-t-xl"
        onOpenAutoFocus={(event) => {
          event.preventDefault();
          heading.current?.focus();
        }}>
        <SheetHeader>
          <SheetTitle ref={heading} tabIndex={-1}>{title}</SheetTitle>
          <SheetDescription>{description}</SheetDescription>
        </SheetHeader>
        <div className="px-4 pb-[max(1rem,env(safe-area-inset-bottom))] sm:px-6">
          {children(() => setOpen(false))}
        </div>
      </SheetContent>
    </Sheet>
  );
}
