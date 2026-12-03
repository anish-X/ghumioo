"use client";

import { useEffect, useId, useRef, useState, type KeyboardEvent } from "react";
import { ArrowUpRight, Search } from "lucide-react";
import { useRouter } from "next/navigation";
import { Input } from "@/components/ui/input";
import { Button } from "@/components/ui/button";
import { findMarketplaceResults, marketplaceQueryLimit, normalizeMarketplaceQuery, type MarketplaceSearchResult } from "@/config/marketplace-navigation";
import { cn } from "@/lib/utils";

export function GlobalSearch({ variant = "header" }: { variant?: "header" | "hero" } = {}) {
  const hero = variant === "hero";
  const router = useRouter();
  const input = useRef<HTMLInputElement>(null);
  const listId = useId();
  const headingId = useId();
  const feedbackId = useId();
  const [query, setQuery] = useState("");
  const [open, setOpen] = useState(false);
  const [active, setActive] = useState(-1);
  const term = normalizeMarketplaceQuery(query);
  const options = findMarketplaceResults(term).slice(0, 6);
  const selected = open ? options[active] : undefined;
  const selectedId = selected ? `${listId}-${selected.kind}-${selected.id}` : undefined;

  useEffect(() => {
    if (selectedId) document.getElementById(selectedId)?.scrollIntoView({ block: "nearest" });
  }, [selectedId]);

  function close() {
    setOpen(false);
    setActive(-1);
  }

  function goTo(result: MarketplaceSearchResult) {
    close();
    setQuery(result.name);
    router.push(result.route);
  }

  function move(event: KeyboardEvent<HTMLInputElement>) {
    if (event.nativeEvent.isComposing) return;

    if (event.key === "Escape" && open) {
      event.preventDefault();
      close();
    } else if (event.key === "ArrowDown" || event.key === "ArrowUp") {
      event.preventDefault();
      setOpen(true);
      if (options.length === 0) return;

      const step = event.key === "ArrowDown" ? 1 : -1;
      setActive((before) => before < 0
        ? (step === 1 ? 0 : options.length - 1)
        : (before + step + options.length) % options.length);
    }
  }

  return (
    <form action="/search" role="search" aria-label={hero ? "Homepage search" : "Marketplace search"}
      className={hero ? "relative w-full max-w-(--container-search)" : "min-w-0 flex-1 lg:relative lg:max-w-100"}
      onBlur={(event) => { if (!event.currentTarget.contains(event.relatedTarget)) close(); }}
      onSubmit={(event) => {
        event.preventDefault();
        if (selected) {
          goTo(selected);
        } else if (term) {
          close();
          router.push(`/search?${new URLSearchParams({ q: term })}`);
        } else {
          setOpen(true);
          input.current?.focus();
        }
      }}>
      <div className={cn("relative", hero && "rounded-pill bg-background sm:flex sm:h-search sm:items-center sm:gap-1 sm:rounded-lg sm:p-1")}>
        <Input
          ref={input}
          aria-label={hero ? "Search Nepal" : "Search Ghumioo"}
          type="text"
          name="q"
          role="combobox"
          aria-autocomplete="list"
          aria-expanded={open}
          aria-controls={open ? listId : undefined}
          aria-activedescendant={selectedId}
          aria-describedby={open && !options.length ? feedbackId : undefined}
          enterKeyHint="search"
          autoComplete="off"
          maxLength={marketplaceQueryLimit}
          placeholder={hero ? "What would you like to do?" : "Search"}
          value={query}
          className={cn(
            "rounded-pill border-transparent pr-3 pl-11 hover:border-input focus-visible:border-ring",
            hero ? "bg-background max-sm:h-13 sm:flex-1 sm:rounded-lg" : "h-touch bg-muted",
          )}
          onFocus={() => setOpen(true)}
          onClick={() => setOpen(true)}
          onChange={(event) => { setQuery(event.target.value); setActive(-1); setOpen(true); }}
          onKeyDown={move}
        />
        <button type="submit" aria-label="Submit search"
          className={cn("control-transition focus-ring absolute inset-y-0 left-0 grid w-touch place-items-center rounded-pill text-muted-foreground hover:text-link", hero && "sm:hidden")}>
          <Search className="size-4" aria-hidden />
        </button>
        {hero && (
          <>
            <Search className="pointer-events-none absolute left-4 hidden size-4 text-muted-foreground sm:block" aria-hidden />
            <Button type="submit" className="hidden w-35 sm:inline-flex">Search</Button>
          </>
        )}
      </div>
      {open && (
        <div className={cn(
          "popup-surface absolute top-full mt-2 max-h-[min(60dvh,22rem)] overflow-auto p-2",
          hero ? "inset-x-0" : "inset-x-4 sm:inset-x-6 lg:inset-x-0",
        )}>
          <p id={headingId} className="px-3 py-2 text-meta font-semibold text-muted-foreground">
            {term ? "Matching destinations and categories" : "Suggested categories"}
          </p>
          <ul id={listId} role="listbox" aria-labelledby={headingId}>
            {options.map((result, index) => (
              <li id={`${listId}-${result.kind}-${result.id}`} key={`${result.kind}-${result.id}`} role="option"
                aria-label={result.name}
                aria-describedby={result.kind === "destination" ? `${listId}-type-${result.id}` : undefined}
                aria-selected={index === active}
                className={cn("flex min-h-touch cursor-pointer items-center justify-between gap-3 rounded-md px-3 text-label font-medium hover:bg-accent", index === active && "bg-accent")}
                onMouseDown={(event) => event.preventDefault()}
                onClick={() => goTo(result)}>
                {result.name}
                <span className="ml-auto flex items-center gap-2 text-meta text-muted-foreground">
                  {result.kind === "destination" && <span id={`${listId}-type-${result.id}`}>Destination</span>}
                  <ArrowUpRight className="size-4 shrink-0" aria-hidden />
                </span>
              </li>
            ))}
          </ul>
          {!options.length && (
            <p id={feedbackId} role="status" className="px-3 py-2 text-label text-muted-foreground">
              No matching destinations or categories. Submit to open search.
            </p>
          )}
        </div>
      )}
    </form>
  );
}
